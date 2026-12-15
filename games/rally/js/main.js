const Q0 = { map: ['desert', 'snow'].includes(new URLSearchParams(location.search).get('map')) ? new URLSearchParams(location.search).get('map') : 'forest' };
// Hardpack Rally look-alike demo (24B). three.js r170, no build step.
import * as THREE from 'three';

// ---------------------------------------------------------------- utils
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rnd = mulberry32(20261214);
const rr = (a, b) => a + (b - a) * rnd();
function hash2(x, y) { let n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}
function fbm(x, y) { return vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3) * 0.15; }

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 1400);

// sky dome
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color(Q0.map === 'desert' ? '#2f86d8' : Q0.map === 'snow' ? '#7fa8cc' : '#3a8fe0') }, mid: { value: new THREE.Color(Q0.map === 'snow' ? '#a9c4dc' : '#5aa4e8') }, hor: { value: new THREE.Color(Q0.map === 'desert' ? '#f1dcb8' : Q0.map === 'snow' ? '#e4edf4' : '#cfe3f2') } },
  vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: 'uniform vec3 top, mid, hor; varying vec3 vP; void main(){ float h = normalize(vP).y; vec3 c = mix(hor, mid, smoothstep(0.0, 0.16, h)); c = mix(c, top, smoothstep(0.16, 0.7, h)); gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}'
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 24, 12), skyMat);
scene.add(sky);

scene.fog = new THREE.Fog(Q0.map === 'desert' ? '#ecd7b4' : Q0.map === 'snow' ? '#dfe8f0' : '#c9dcea', 110, 520);

// lights
const hemi = new THREE.HemisphereLight('#cfe4ff', '#6f7a45', 1.15);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff3dc', 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
const SC = 48;
Object.assign(sun.shadow.camera, { left: -SC, right: SC, top: SC, bottom: -SC, near: 1, far: 260 });
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
scene.add(sun); scene.add(sun.target);
const SUN_DIR = new THREE.Vector3(-0.55, 0.78, -0.35).normalize();

// ---------------------------------------------------------------- stage path
// heading in degrees, segments [length, turn-degrees]; positive turn = right
// ---- r28: map / speed selection from URL (menu reloads with these)
const Q = new URLSearchParams(location.search);
const MAPS = {
  forest: { name: 'Forest Gravel', segs: null },
  desert: { name: 'Desert Canyon', segs: [
    [140, 0], [60, 30], [120, 0], [90, -40], [70, 0], [80, 110], [110, 0], [60, -25],
    [130, 0], [70, 70], [90, 0], [60, -120], [100, 0], [80, 35], [120, 0], [70, -60],
    [60, 0], [90, 90], [130, 0], [60, -45], [100, 20], [140, 0], [80, 0] ] },
  snow: { name: 'Snow Pass', segs: [
    [90, 0], [60, 80], [60, 0], [60, -90], [80, 0], [50, 45], [50, -45], [70, 0],
    [60, 120], [90, 0], [60, -70], [70, 0], [50, -50], [60, 60], [100, 0], [60, 100],
    [70, -110], [80, 0], [60, 40], [110, 0], [70, -30], [90, 0], [70, 0] ] },
};
const MAP = MAPS[Q.get('map')] ? Q.get('map') : 'forest';
const SPEEDS = { slow: { name: 'Slow', mul: 0.72, steer: 1.15 }, normal: { name: 'Normal', mul: 1.0, steer: 1.0 }, fast: { name: 'Fast', mul: 1.25, steer: 0.86 }, insane: { name: 'Insane', mul: 1.5, steer: 0.74 } };
const SPD = SPEEDS[Q.get('speed')] ? Q.get('speed') : 'normal';
const SPEED_MUL = SPEEDS[SPD].mul;
const SEGS = MAPS[MAP].segs || [
  [110, 0], [70, 55], [90, 0], [80, -75], [60, 0], [90, 40], [120, 0], [70, -95],
  [80, 0], [60, 60], [100, 25], [70, 0], [80, -50], [110, 0], [60, 80], [90, -30],
  [100, 0], [70, -60], [90, 45], [120, 0], [80, 70], [100, -40], [90, 0], [60, 0]
];
const DS = 1.5;
const P = []; // {x,z,y,h,tx,tz,nx,nz,curv,bank,s}
{
  let x = 0, z = 0, h = 0, s = 0;
  const push = () => { P.push({ x, z, h, s }); };
  push();
  for (const [len, turn] of SEGS) {
    const n = Math.round(len / DS);
    const dh = THREE.MathUtils.degToRad(turn) / n;
    // ease the turn in and out: use sine profile
    const w = []; let sum = 0;
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; const k = turn === 0 ? 1 : Math.sin(Math.PI * t) ** 0.7; w.push(k); sum += k; }
    for (let i = 0; i < n; i++) {
      h += dh * n * (w[i] / sum);
      x += Math.sin(h) * DS; z += Math.cos(h) * DS; s += DS;
      push();
    }
  }
  for (let i = 0; i < P.length; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
    let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz); tx /= l; tz /= l;
    P[i].tx = tx; P[i].tz = tz; P[i].nx = tz; P[i].nz = -tx; // right normal
  }
  // curvature (signed, + = right turn)
  for (let i = 0; i < P.length; i++) {
    const a = P[Math.max(0, i - 4)], b = P[Math.min(P.length - 1, i + 4)];
    let d = b.h - a.h; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    P[i].curv = d / ((b.s - a.s) || 1);
  }
  // smooth curvature
  const cs = P.map(p => p.curv);
  for (let i = 0; i < P.length; i++) { let acc = 0, c = 0; for (let k = -4; k <= 4; k++) { const j = i + k; if (j >= 0 && j < P.length) { acc += cs[j]; c++; } } P[i].curv = acc / c; }
  // elevation: rolling hills
  for (let i = 0; i < P.length; i++) { const s = P[i].s; P[i].y = 5.5 * Math.sin(s * 0.011 + 0.6) + 3.0 * Math.sin(s * 0.027 + 2.0) + 1.4 * Math.sin(s * 0.052); }
  // bank: outside of corner higher. bank angle positive means right side higher (left turns, curv<0)
  for (let i = 0; i < P.length; i++) P[i].bank = clamp(-P[i].curv * 7.5, -0.2, 0.2);
}
const ROAD_HALF = 4.0, SHLD = 6.2, CORR = 80;
const N = P.length;
const STAGE_LEN = P[N - 1].s;

function nearestIdx(x, z, hint) {
  let best = -1, bd = Infinity;
  const lo = hint == null ? 0 : Math.max(0, hint - 40), hi = hint == null ? N - 1 : Math.min(N - 1, hint + 40);
  for (let i = lo; i <= hi; i++) { const dx = P[i].x - x, dz = P[i].z - z; const d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; } }
  if (hint != null && (best === lo || best === hi) && bd > 400) return nearestIdx(x, z, null);
  return best;
}
// returns {i, lat, s}
function locate(x, z, hint) {
  const i = nearestIdx(x, z, hint);
  const p = P[i];
  const dx = x - p.x, dz = z - p.z;
  const lat = dx * p.nx + dz * p.nz;
  const along = dx * p.tx + dz * p.tz;
  return { i, lat, s: p.s + along, along };
}
function roadY(i, lat) { const p = P[i]; return p.y + clamp(lat, -SHLD - 2, SHLD + 2) * Math.tan(p.bank); }
// r28: continuous road height. The old car placement used the nearest 1.5 m sample only,
// so the car's Y jumped in steps every time the nearest sample changed (the "bounce").
function roadYAt(L) {
  const i = L.i, a = L.along || 0;
  let j, t;
  if (a >= 0) { j = Math.min(N - 1, i + 1); t = j === i ? 0 : clamp(a / Math.max(0.01, P[j].s - P[i].s), 0, 1); }
  else { j = Math.max(0, i - 1); t = j === i ? 0 : clamp(-a / Math.max(0.01, P[i].s - P[j].s), 0, 1); }
  const y = lerp(P[i].y, P[j].y, t);
  const bank = lerp(P[i].bank, P[j].bank, t);
  return { y: y + clamp(L.lat, -SHLD - 2, SHLD + 2) * Math.tan(bank), bank, yc: y };
}
function slopeAt(L) {
  const s = L.s, d = 4.5;
  const at = (ss) => { const k = clamp(Math.round(ss / DS), 0, N - 1); return P[k].y; };
  return (at(s + d) - at(s - d)) / (2 * d);
}
function terrainH(x, z, hint) {
  const L = locate(x, z, hint);
  const base = roadY(L.i, L.lat);
  const a = Math.abs(L.lat);
  const w = smooth(SHLD, SHLD + 22, a);
  const n = (fbm(x * 0.018, z * 0.018) - 0.5) * 9 + (fbm(x * 0.06, z * 0.06) - 0.5) * 1.6;
  const berm = smooth(SHLD, SHLD + 3, a) * (1 - smooth(SHLD + 3, SHLD + 9, a)) * 0.5;
  return base + berm + w * n;
}

// ---------------------------------------------------------------- textures
function canvasTex(w, h, draw, rep = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}
// road: u across width (0..1 over 2*SHLD), v along
const roadTex = canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = MAP === 'desert' ? '#d9b27e' : MAP === 'snow' ? '#c9d3dc' : '#c8a888'; g.fillRect(0, 0, w, h);
  // gravel speckle
  for (let i = 0; i < 9000; i++) {
    const v = rnd(); g.fillStyle = v < 0.5 ? 'rgba(120,90,62,' + rr(0.05, 0.22) + ')' : 'rgba(240,222,196,' + rr(0.05, 0.25) + ')';
    g.fillRect(rnd() * w, rnd() * h, rr(1, 3), rr(1, 3));
  }
  // broad soft tonal patches
  for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(150,115,82,' + rr(0.04, 0.1) + ')'; g.beginPath(); g.ellipse(rnd() * w, rnd() * h, rr(20, 70), rr(30, 120), 0, 0, 7); g.fill(); }
  const uOf = (lat) => (lat + SHLD) / (2 * SHLD) * w;
  // faint center wear
  // tire track pairs: two lanes, each lane two grooves ~1.5 m apart
  const grooves = [-2.55, -1.05, 1.05, 2.55];
  for (const gl of grooves) {
    const cx = uOf(gl), gw = 0.42 / (2 * SHLD) * w;
    const grd = g.createLinearGradient(cx - gw, 0, cx + gw, 0);
    grd.addColorStop(0, 'rgba(118,86,60,0)'); grd.addColorStop(0.5, 'rgba(112,80,55,0.55)'); grd.addColorStop(1, 'rgba(118,86,60,0)');
    g.fillStyle = grd; g.fillRect(cx - gw, 0, gw * 2, h);
    // darker thin core line
    g.fillStyle = 'rgba(100,72,50,0.28)'; g.fillRect(cx - gw * 0.18, 0, gw * 0.36, h);
  }
  // edge wear toward shoulders
  for (const side of [-1, 1]) {
    const x0 = uOf(side * ROAD_HALF);
    const grd = g.createLinearGradient(x0 - side * 30, 0, x0 + side * 40, 0);
    grd.addColorStop(0, 'rgba(140,110,80,0)'); grd.addColorStop(1, 'rgba(125,105,70,0.35)');
    g.fillStyle = grd; g.fillRect(Math.min(x0 - side * 30, x0 + side * 40), 0, 70, h);
  }
});
roadTex.repeat.set(1, 1);

// ---------------------------------------------------------------- road ribbon + shoulders/terrain strip
function buildStrip(cols, fn, material, step = 1) {
  const pos = [], uv = [], col = [], idx = [];
  const rows = Math.floor((N - 1) / step) + 1;
  for (let r = 0; r < rows; r++) {
    const i = Math.min(N - 1, r * step);
    for (let c = 0; c < cols.length; c++) {
      const v = fn(i, cols[c], c);
      pos.push(v.x, v.y, v.z); uv.push(v.u, v.v); if (v.color) col.push(v.color.r, v.color.g, v.color.b);
    }
  }
  const nc = cols.length;
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < nc - 1; c++) {
    const a = r * nc + c, b = a + 1, d = a + nc, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, material); m.receiveShadow = true;
  scene.add(m); return m;
}
const roadMat = new THREE.MeshLambertMaterial({ map: roadTex });
const roadCols = []; for (let k = 0; k <= 12; k++) roadCols.push(-SHLD + (2 * SHLD) * k / 12);
buildStrip(roadCols, (i, lat) => {
  const p = P[i];
  return { x: p.x + p.nx * lat, y: roadY(i, lat) + 0.03, z: p.z + p.nz * lat, u: (lat + SHLD) / (2 * SHLD), v: p.s / 9 };
}, roadMat);

// terrain: strip from -CORR..CORR with vertex colors, plus outer plane
const PAL = {
  forest: ['#7c8a52', '#8d9660', '#6a7a4a', '#a98f66'],
  desert: ['#d8a25e', '#e2b574', '#c48a4a', '#c9986a'],
  snow: ['#e6edf3', '#f4f8fb', '#cfdbe6', '#b9c6d2'],
}[MAP];
const grassA = new THREE.Color(PAL[0]), grassB = new THREE.Color(PAL[1]), grassC = new THREE.Color(PAL[2]), dirtEdge = new THREE.Color(PAL[3]);
function grassColor(x, z, lat, out) {
  const n = fbm(x * 0.05, z * 0.05), n2 = vnoise(x * 0.2, z * 0.2);
  out.copy(grassA).lerp(grassB, n).lerp(grassC, n2 * 0.35);
  const e = 1 - smooth(SHLD - 0.6, SHLD + 1.8, Math.abs(lat));
  out.lerp(dirtEdge, e * 0.75);
  return out;
}
const tmpC = new THREE.Color();
const terrCols = []; for (let k = -40; k <= 40; k++) terrCols.push(k * 2);
buildStrip(terrCols, (i, lat) => {
  const p = P[i];
  const x = p.x + p.nx * lat, z = p.z + p.nz * lat;
  const y = Math.abs(lat) <= SHLD ? roadY(i, lat) - 0.02 : terrainH(x, z, i);
  return { x, y, z, u: 0, v: 0, color: grassColor(x, z, lat, tmpC).clone() };
}, new THREE.MeshLambertMaterial({ vertexColors: true }), 2);

// outer ground
{
  const box = new THREE.Box3();
  for (const p of P) box.expandByPoint(new THREE.Vector3(p.x, 0, p.z));
  box.expandByScalar(CORR + 600);
  const w = box.max.x - box.min.x, d = box.max.z - box.min.z;
  const g = new THREE.PlaneGeometry(w, d, 90, 90); g.rotateX(-Math.PI / 2);
  const pa = g.attributes.position, cols = [];
  for (let k = 0; k < pa.count; k++) {
    const x = pa.getX(k) + (box.min.x + box.max.x) / 2, z = pa.getZ(k) + (box.min.z + box.max.z) / 2;
    pa.setX(k, x); pa.setZ(k, z);
    const L = locate(x, z, null);
    let y;
    if (Math.abs(L.lat) < CORR - 4 && L.s > -4 && L.s < STAGE_LEN + 4) y = Math.min(terrainH(x, z, L.i), roadY(L.i, 0)) - 6;
    else y = terrainH(x, z, L.i) + (fbm(x * 0.006, z * 0.006) - 0.4) * 14;
    pa.setY(k, y - 0.05);
    grassColor(x, z, 99, tmpC); cols.push(tmpC.r, tmpC.g, tmpC.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); m.receiveShadow = true;
  scene.add(m);
}

// ---------------------------------------------------------------- geometry helpers
function paint(geo, color, jitter = 0.06) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.attributes.position.count; const cols = new Float32Array(n * 3);
  const c = new THREE.Color(color);
  for (let f = 0; f < n; f += 3) {
    const k = 1 + (rnd() - 0.5) * 2 * jitter;
    for (let j = 0; j < 3; j++) { cols[(f + j) * 3] = c.r * k; cols[(f + j) * 3 + 1] = c.g * k; cols[(f + j) * 3 + 2] = c.b * k; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return g;
}
function mergeGeos(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of list) {
    const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.color) col.set(g.attributes.color.array, o * 3); else col.fill(1, o * 3, (o + c) * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += c;
  }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  m.setAttribute('color', new THREE.BufferAttribute(col, 3));
  m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return m;
}
function xform(g, { x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0 } = {}) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
  g.applyMatrix4(m); return g;
}

// ---------------------------------------------------------------- trees
const chunkMeshes = [];
function addChunked(geo, mat, items, chunkLen, shadow, extraScaleY) {
  const groups = new Map();
  for (const t of items) { const c = Math.floor(t.sAlong / chunkLen); if (!groups.has(c)) groups.set(c, []); groups.get(c).push(t); }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const arr of groups.values()) {
    const im = new THREE.InstancedMesh(geo, mat, arr.length);
    arr.forEach((t, j) => { q.setFromAxisAngle(up, t.r); m4.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(t.s, t.s * (extraScaleY ? rr(0.95, 1.1) : 1), t.s)); im.setMatrixAt(j, m4); });
    im.castShadow = shadow; im.receiveShadow = shadow;
    im.computeBoundingSphere();
    im.userData.tree = shadow; im.userData.hidden = new Map();
    chunkMeshes.push(im);
    scene.add(im);
  }
}
const treeSpots = [];
function pineGeo(kind) {
  const parts = [];
  const trunkH = kind === 0 ? 3.2 : 2.6;
  parts.push(paint(xform(new THREE.CylinderGeometry(0.2, 0.38, trunkH + 1, 6), { y: (trunkH + 1) / 2 }), '#5a3b2a', 0.08));
  const greens = kind === 0 ? ['#4a5c45', '#52644b', '#596b50', '#4e6048'] : ['#62714c', '#6a7952', '#717f58'];
  const tiers = kind === 0 ? 7 : 6;
  const baseR = kind === 0 ? 3.1 : 2.7;
  const top = kind === 0 ? 16 : 12;
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers;
    const r = baseR * (1 - f * 0.8);
    const y0 = trunkH * 0.35 + f * (top - trunkH * 0.35) * 0.92;
    const hgt = (top - trunkH * 0.35) / tiers * 1.9;
    const cone = new THREE.ConeGeometry(r, hgt, 8, 1);
    // jagged skirt: pull alternate rim verts out and down (drooping boughs)
    const pa = cone.attributes.position;
    for (let k = 0; k < pa.count; k++) { if (pa.getY(k) < 0) { const alt = k % 2; const s = alt ? 1.12 : 0.86; pa.setX(k, pa.getX(k) * s); pa.setZ(k, pa.getZ(k) * s); if (alt) pa.setY(k, pa.getY(k) - hgt * 0.12); } }
    cone.computeVertexNormals();
    parts.push(paint(xform(cone, { y: y0 + hgt / 2, ry: t * 0.5 }), greens[t % 3], 0.07));
  }
  return mergeGeos(parts);
}
function blobGeo(kind) {
  const parts = [];
  const trunkH = kind === 0 ? 7 : 5.5;
  parts.push(paint(xform(new THREE.CylinderGeometry(0.28, 0.5, trunkH + 2, 6), { y: (trunkH + 2) / 2 }), '#4a3540', 0.06));
  const greens = kind === 0 ? ['#5c6b4e', '#647356', '#56654a', '#6c7a5c'] : ['#7a8356', '#828a5c', '#727b50'];
  const blobs = kind === 0 ? 5 : 4;
  for (let b = 0; b < blobs; b++) {
    const r = kind === 0 ? rr(2.6, 3.8) : rr(2.2, 3.2);
    const ico = new THREE.IcosahedronGeometry(r, 0);
    // lumpy
    const pa = ico.attributes.position;
    for (let k = 0; k < pa.count; k++) { const s = 1 + (hash2(pa.getX(k) * 3.1 + b, pa.getZ(k) * 2.7 + pa.getY(k)) - 0.5) * 0.35; pa.setXYZ(k, pa.getX(k) * s, pa.getY(k) * s * 0.85, pa.getZ(k) * s); }
    ico.computeVertexNormals();
    const a = b / blobs * Math.PI * 2 + rr(-0.4, 0.4);
    const rad = b === 0 ? 0 : rr(1.4, 2.6);
    parts.push(paint(xform(ico, { x: Math.cos(a) * rad, y: trunkH + (kind === 0 ? 3.2 : 2.6) + (b === 0 ? 1.2 : rr(-0.8, 1.6)), z: Math.sin(a) * rad, ry: rr(0, 3) }), greens[b % greens.length], 0.06));
  }
  return mergeGeos(parts);
}
function rockGeo(kind) {
  const g = new THREE.DodecahedronGeometry(kind === 0 ? 2.6 : 1.6, 0);
  const pa = g.attributes.position;
  for (let k = 0; k < pa.count; k++) { const q = 1 + (hash2(pa.getX(k) * 2.3 + kind, pa.getZ(k) * 1.7 + pa.getY(k)) - 0.5) * 0.4; pa.setXYZ(k, pa.getX(k) * q * 1.2, pa.getY(k) * q * (kind === 0 ? 1.1 : 0.7), pa.getZ(k) * q); }
  g.computeVertexNormals();
  return paint(xform(g, { y: kind === 0 ? 1.6 : 0.6 }), kind === 0 ? '#b5623a' : '#c9764a', 0.08);
}
function cactusGeo(kind) {
  const parts = [];
  const h = kind === 0 ? 4.2 : 3.0;
  parts.push(paint(xform(new THREE.CylinderGeometry(0.38, 0.45, h, 7), { y: h / 2 }), '#4f8a45', 0.06));
  for (const sd of [-1, 1]) {
    parts.push(paint(xform(new THREE.CylinderGeometry(0.24, 0.26, 1.3, 6), { x: sd * 0.75, y: h * 0.55, rz: Math.PI / 2 }), '#4f8a45', 0.06));
    parts.push(paint(xform(new THREE.CylinderGeometry(0.24, 0.26, 1.4, 6), { x: sd * 1.3, y: h * 0.55 + 0.6 }), '#57964b', 0.06));
  }
  return mergeGeos(parts);
}
function mesaGeo() {
  const parts = [];
  parts.push(paint(xform(new THREE.CylinderGeometry(9, 13, 7, 7), { y: 3.5 }), '#b5623a', 0.05));
  parts.push(paint(xform(new THREE.CylinderGeometry(6, 8.5, 6, 7), { y: 10 }), '#c4734a', 0.05));
  parts.push(paint(xform(new THREE.CylinderGeometry(5.6, 6, 1.2, 7), { y: 13.4 }), '#d08a5a', 0.04));
  return mergeGeos(parts);
}
const treeDefs = MAP === 'desert' ? [
  { geo: rockGeo(0), s: [0.8, 1.8] },
  { geo: cactusGeo(0), s: [0.8, 1.3] },
  { geo: rockGeo(1), s: [0.8, 1.6] },
  { geo: mesaGeo(), s: [0.9, 1.6] },
] : [
  { geo: pineGeo(0), s: [0.85, 1.35] },
  { geo: pineGeo(1), s: [0.8, 1.2] },
  { geo: blobGeo(0), s: [0.85, 1.3] },
  { geo: blobGeo(1), s: [0.8, 1.25] },
];
if (MAP === 'snow') {
  for (const d of treeDefs) {
    const c = d.geo.attributes.color;
    for (let k = 0; k < c.count; k++) {
      const r = c.getX(k), g = c.getY(k), b = c.getZ(k);
      if (g > r * 1.05) { c.setXYZ(k, r * 0.55 + 0.42, g * 0.6 + 0.42, b * 0.6 + 0.46); } // snow on foliage
      else { c.setXYZ(k, r * 0.8, g * 0.8, b * 0.85); }
    }
  }
}
const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
// fade foliage that is very close to the chase camera (camera inside/behind a canopy) so the car stays visible
treeMat.onBeforeCompile = (sh) => {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>
varying float vCamDist;`)
    .replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 wp = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
wp = instanceMatrix * wp;
#endif
wp = modelMatrix * wp; vCamDist = distance(wp.xyz, cameraPosition); }`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
varying float vCamDist;`)
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
{
  float fade = smoothstep(9.0, 12.0, vCamDist);
  float dn = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  if (dn > fade) discard;
}`);
};

{
  // scatter along the corridor
  const buckets = treeDefs.map(() => []);
  for (let i = 4; i < N - 2; i += 2) {
    const p = P[i];
    for (const side of [-1, 1]) {
      if (rnd() < 0.2) continue;
      const lat = side * rr(SHLD + 2.5, SHLD + 26);
      const x = p.x + p.nx * lat + rr(-1.5, 1.5), z = p.z + p.nz * lat + rr(-1.5, 1.5);
      const L = locate(x, z, i);
      if (Math.abs(L.lat) < SHLD + 2) continue;
      if (MAP === 'desert' && rnd() < 0.62) continue;
      let k = rnd() < 0.45 ? (rnd() < 0.6 ? 0 : 1) : (rnd() < 0.65 ? 2 : 3);
      if (MAP === 'desert') k = rnd() < 0.45 ? 0 : rnd() < 0.6 ? 1 : 2;
      buckets[k].push({ x, y: terrainH(x, z, L.i) - 0.1, z, s: rr(treeDefs[k].s[0], treeDefs[k].s[1]), r: rr(0, 6.28), sAlong: p.s });
    }
    // far forest fill
    for (let q = 0; q < 3; q++) {
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * rr(SHLD + 26, CORR + 160);
      const x = p.x + p.nx * lat, z = p.z + p.nz * lat;
      const L = locate(x, z, i);
      if (Math.abs(L.lat) < SHLD + 24) continue;
      let k = rnd() < 0.5 ? (rnd() < 0.6 ? 0 : 1) : (rnd() < 0.65 ? 2 : 3);
      if (MAP === 'desert') { if (rnd() < 0.7) continue; k = rnd() < 0.35 ? 3 : rnd() < 0.5 ? 0 : 2; }
      buckets[k].push({ x, y: terrainH(x, z, L.i) - 0.1, z, s: rr(treeDefs[k].s[0], treeDefs[k].s[1]) * 1.05, r: rr(0, 6.28), sAlong: p.s });
    }
  }
  buckets.forEach((arr, k) => addChunked(treeDefs[k].geo, treeMat, arr, 220, true, true));
}

// grass tufts and rocks
{
  const tuftParts = [];
  for (let k = 0; k < 3; k++) {
    const b = new THREE.ConeGeometry(0.12, rr(0.7, 1.1), 3);
    tuftParts.push(paint(xform(b, { x: rr(-0.2, 0.2), y: 0.4, z: rr(-0.2, 0.2), rz: rr(-0.35, 0.35), rx: rr(-0.3, 0.3) }), MAP === 'desert' ? (k === 1 ? '#b99a62' : '#a98a55') : MAP === 'snow' ? (k === 1 ? '#8fa08c' : '#7d8f80') : k === 1 ? '#9aa26a' : '#87925c', 0.1));
  }
  const tuft = mergeGeos(tuftParts);
  const spots = [];
  for (let i = 2; i < N - 2; i += 1) {
    const p = P[i];
    for (let q = 0; q < 3; q++) {
      const side = rnd() < 0.5 ? -1 : 1;
      const lat = side * rr(SHLD + 0.6, SHLD + 22);
      const x = p.x + p.nx * lat + rr(-1, 1), z = p.z + p.nz * lat + rr(-1, 1);
      const L = locate(x, z, i); if (Math.abs(L.lat) < SHLD + 0.4) continue;
      spots.push({ x, y: terrainH(x, z, L.i), z, s: rr(0.7, 1.4), r: rr(0, 6.28), sAlong: p.s });
    }
  }
  addChunked(tuft, treeMat, spots, 220, false, false);
}

// ---------------------------------------------------------------- clouds
{
  const parts = [];
  for (let k = 0; k < 5; k++) { const ico = new THREE.IcosahedronGeometry(rr(8, 14), 1); parts.push(paint(xform(ico, { x: k * 9 - 18, y: rr(-2, 3) + (k === 2 ? 4 : 0), z: rr(-4, 4), sy: 0.55 }), '#ffffff', 0.02)); }
  const cloudGeo = mergeGeos(parts);
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: '#888888' });
  const box = new THREE.Box3(); for (const p of P) box.expandByPoint(new THREE.Vector3(p.x, 0, p.z));
  const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  const im = new THREE.InstancedMesh(cloudGeo, mat, 26);
  const m4 = new THREE.Matrix4();
  for (let k = 0; k < 26; k++) { const s = rr(0.8, 1.8); m4.compose(new THREE.Vector3(cx + rr(-700, 700), rr(120, 210), cz + rr(-700, 700)), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rr(0, 6)), new THREE.Vector3(s, s, s)); im.setMatrixAt(k, m4); }
  im.frustumCulled = false; scene.add(im);
}

// ---------------------------------------------------------------- gates
const GATES = 20;
const gates = [];
{
  const bannerTex = (text, bg, fg) => canvasTex(512, 96, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.font = 'bold 64px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 3); }, false);
  const postMat = new THREE.MeshLambertMaterial({ color: '#f2f2ee' });
  const postMat2 = new THREE.MeshLambertMaterial({ color: '#d8452f' });
  for (let k = 1; k <= GATES; k++) {
    const s = 40 + (STAGE_LEN - 80) * (k - 1) / (GATES - 1);
    const i = clamp(Math.round(s / DS), 0, N - 1);
    const p = P[i];
    const grp = new THREE.Group();
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 4.2, 6), k % 2 ? postMat : postMat2);
      const lat = side * (SHLD + 0.8);
      post.position.set(p.x + p.nx * lat, roadY(i, lat) + 2.1, p.z + p.nz * lat);
      post.castShadow = true; grp.add(post);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.7), new THREE.MeshLambertMaterial({ color: side < 0 ? '#e8452f' : '#f4f1e6', side: THREE.DoubleSide }));
      flag.position.set(p.x + p.nx * (lat - side * 0.55), roadY(i, lat) + 3.7, p.z + p.nz * (lat - side * 0.55));
      flag.rotation.y = Math.atan2(p.tx, p.tz); grp.add(flag);
    }
    const last = k === GATES;
    const ban = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 0.8), new THREE.MeshBasicMaterial({ map: bannerTex(last ? 'FINISH' : 'GATE ' + k, last ? '#111a2a' : '#f0b93a', last ? '#ffffff' : '#1a1a1a'), side: THREE.DoubleSide }));
    ban.position.set(p.x, p.y + 5.6, p.z); ban.scale.setScalar(0.42); ban.rotation.y = Math.atan2(-p.tx, -p.tz);
    grp.add(ban);
    scene.add(grp);
    gates.push({ s: p.s, i, grp });
  }
}

// gates: merge posts and flags into instanced meshes (fewer draw calls)
{
  const postGeos = [], flagGeos = [];
  const m4 = new THREE.Matrix4();
  gates.forEach((g, gi) => {
    const kids = [...g.grp.children];
    kids.forEach((ch, idx) => {
      ch.updateMatrixWorld(true);
      if (idx < 4) {
        const geo = ch.geometry.clone().applyMatrix4(ch.matrixWorld);
        (idx % 2 === 0 ? postGeos : flagGeos).push({ geo, k: gi });
      }
    });
  });
  // simpler: just merge posts+flags of all gates into two static meshes
  const posts = mergeGeos(postGeos.map((o) => paint(o.geo.index ? o.geo.toNonIndexed() : o.geo, o.k % 2 === 0 ? '#f2f2ee' : '#d8452f', 0.0)));
  const pm = new THREE.Mesh(posts, new THREE.MeshLambertMaterial({ vertexColors: true })); pm.castShadow = true; scene.add(pm);
  const flags = mergeGeos(flagGeos.map((o, j) => paint(o.geo.index ? o.geo.toNonIndexed() : o.geo, (j % 2 === 0) ? '#e8452f' : '#f4f1e6', 0.0)));
  const fm = new THREE.Mesh(flags, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })); scene.add(fm);
  for (const g of gates) { const kids = [...g.grp.children]; kids.forEach((ch, idx) => { if (idx < 4) g.grp.remove(ch); }); }
}

// ---------------------------------------------------------------- car
const car = new THREE.Group(); scene.add(car);
const body = new THREE.Group(); car.add(body);
const tailMats = [];
{
  const red = new THREE.MeshLambertMaterial({ color: '#d8261c' });
  const redDark = new THREE.MeshLambertMaterial({ color: '#b51d16' });
  const glass = new THREE.MeshLambertMaterial({ color: '#1d2233' });
  const black = new THREE.MeshLambertMaterial({ color: '#1a1a1c' });
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  // lower body
  add(new THREE.BoxGeometry(1.78, 0.62, 4.15), red, 0, 0.62, 0);
  // hood sloping: a wedge
  const hood = add(new THREE.BoxGeometry(1.72, 0.12, 1.25), red, 0, 0.95, 1.42); hood.rotation.x = 0.05;
  // cabin: greenhouse with sloped front/back via scaled box -> use custom geometry
  {
    const hw = 0.8, zb = -1.55, zf = 0.78, y0 = 0.92, y1 = 1.5, inset = 0.32, inTop = 0.1;
    const v = [
      // bottom
      [-hw, y0, zb], [hw, y0, zb], [hw, y0, zf], [-hw, y0, zf],
      // top
      [-hw + inTop, y1, zb + 0.28], [hw - inTop, y1, zb + 0.28], [hw - inTop, y1, zf - inset - 0.25], [-hw + inTop, y1, zf - inset - 0.25],
    ];
    const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [3, 7, 6], [3, 6, 2], [0, 1, 5], [0, 5, 4], [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5]];
    const pos = []; for (const t of f) for (const k of t) pos.push(...v[k]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    const cab = new THREE.Mesh(g, glass); cab.castShadow = true; body.add(cab);
    // roof panel
    add(new THREE.BoxGeometry(1.5, 0.05, 1.75), red, 0, 1.52, -0.55);
    // pillars hint: red A-pillar strips
  }
  // rear hatch panel
  add(new THREE.BoxGeometry(1.74, 0.42, 0.12), red, 0, 0.74, -2.08);
  // bumpers
  add(new THREE.BoxGeometry(1.82, 0.26, 0.22), black, 0, 0.4, -2.12);
  add(new THREE.BoxGeometry(1.82, 0.28, 0.22), black, 0, 0.42, 2.12);
  // wheel arches (black fenders)
  for (const sx of [-1, 1]) for (const zz of [-1.3, 1.32]) add(new THREE.BoxGeometry(0.12, 0.34, 1.0), black, sx * 0.9, 0.62, zz);
  // side skirts
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.06, 0.16, 1.7), black, sx * 0.9, 0.36, 0);
  // tail lights
  const tl = new THREE.MeshLambertMaterial({ color: '#ff3a22', emissive: '#ff2010', emissiveIntensity: 0.9 });
  tailMats.push(tl);
  for (const sx of [-1, 1]) { add(new THREE.BoxGeometry(0.5, 0.16, 0.06), tl, sx * 0.56, 0.86, -2.15); }
  // plate
  const plateTex = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#f4f1e6'; g.fillRect(0, 0, w, h); g.strokeStyle = '#222'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); g.fillStyle = '#111'; g.font = 'bold 44px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('WISHLIST', w / 2, h / 2 + 2); }, false);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.17), new THREE.MeshBasicMaterial({ map: plateTex }));
  plate.position.set(0, 0.66, -2.155); plate.rotation.y = Math.PI; body.add(plate);
  // rear text "HAYAI TURBO"
  const txtTex = canvasTex(256, 48, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#f6e7c8'; g.font = 'bold 30px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('HAYAI TURBO', w / 2, h / 2); }, false);
  const txt = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.13), new THREE.MeshBasicMaterial({ map: txtTex, transparent: true }));
  txt.position.set(0, 0.9, -2.15); txt.rotation.y = Math.PI; body.add(txt);
  // roof spoiler / wing
  add(new THREE.BoxGeometry(1.62, 0.06, 0.34), redDark, 0, 1.56, -1.62).rotation.x = -0.12;
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.05, 0.16, 0.22), redDark, sx * 0.72, 1.48, -1.6);
  // mirrors
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.2, 0.1, 0.12), red, sx * 0.92, 1.05, 0.55);
  // mud flaps
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.36, 0.3, 0.04), black, sx * 0.86, 0.3, -1.82);
  // exhaust
  const ex = add(new THREE.CylinderGeometry(0.08, 0.08, 0.2, 10), new THREE.MeshLambertMaterial({ color: '#888' }), 0.42, 0.36, -2.2); ex.rotation.x = Math.PI / 2;
  // headlights
  const hl = new THREE.MeshLambertMaterial({ color: '#fff6d8', emissive: '#554422' });
  for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.46, 0.14, 0.05), hl, sx * 0.58, 0.84, 2.08);
  // front plate
  const fp = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.14), new THREE.MeshBasicMaterial({ map: plateTex }));
  fp.position.set(0, 0.5, 2.24); body.add(fp);
}
// extra body detail: rear window, wiper, roof scoop, rear plate recess, mud flaps already, side intake
{
  const glass2 = new THREE.MeshLambertMaterial({ color: '#232a40' });
  const black2 = new THREE.MeshLambertMaterial({ color: '#161618' });
  const red2 = new THREE.MeshLambertMaterial({ color: '#c9201a' });
  const rw = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.46), glass2); rw.position.set(0, 1.22, -1.5); rw.rotation.x = -0.32; rw.rotation.y = Math.PI; body.add(rw);
  const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.025, 0.03), black2); wiper.position.set(0.1, 1.08, -1.57); wiper.rotation.z = 0.25; body.add(wiper);
  const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.45), red2); scoop.position.set(0, 1.57, -0.2); body.add(scoop);
  for (const sx of [-1, 1]) { const intake = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.4), black2); intake.position.set(sx * 0.9, 0.72, -0.75); body.add(intake); }
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.12, 0.1), black2); diffuser.position.set(0, 0.28, -2.2); body.add(diffuser);
  for (const sx of [-1, 1]) { const plate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.15, 0.05), new THREE.MeshLambertMaterial({ color: '#ff6a2a', emissive: '#aa3010' })); plate.position.set(sx * 0.56, 0.86, -2.19); }
}
// merge static body meshes by material to cut draw calls
{
  body.updateMatrixWorld(true);
  const groups = new Map();
  for (const ch of [...body.children]) {
    if (!ch.isMesh || Array.isArray(ch.material) || ch.material.transparent || ch.material.map) continue;
    const key = ch.material.uuid + '|' + ch.castShadow;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ch);
  }
  const inv = new THREE.Matrix4().copy(body.matrixWorld).invert();
  for (const arr of groups.values()) {
    if (arr.length < 2) continue;
    const geos = arr.map((m) => { const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld)); if (!g.attributes.normal) g.computeVertexNormals(); return g; });
    const merged = mergeGeos(geos);
    const mesh = new THREE.Mesh(merged, arr[0].material); mesh.castShadow = arr[0].castShadow;
    body.add(mesh);
    for (const m of arr) body.remove(m);
  }
}
// wheels: car faces +Z
const wheels = [];
{
  const tireMat = new THREE.MeshLambertMaterial({ color: '#1c1c1e' });
  const rimTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#d8b24a'; g.fillRect(0, 0, w, h); g.fillStyle = '#2a2a2a';
    for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; g.beginPath(); g.arc(64 + Math.cos(a) * 34, 64 + Math.sin(a) * 34, 12, 0, 7); g.fill(); }
    g.fillStyle = '#555'; g.beginPath(); g.arc(64, 64, 12, 0, 7); g.fill();
  }, false);
  const rimMat = new THREE.MeshLambertMaterial({ map: rimTex });
  for (const [sx, zz, front] of [[-1, 1.32, true], [1, 1.32, true], [-1, -1.3, false], [1, -1.3, false]]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * 0.86, 0.36, zz); car.add(pivot);
    const spin = new THREE.Group(); pivot.add(spin);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 14), tireMat); tire.rotation.z = Math.PI / 2; tire.castShadow = true; spin.add(tire);
    for (const sd of [-1, 1]) { const rim = new THREE.Mesh(new THREE.CircleGeometry(0.23, 14), rimMat); rim.rotation.y = sd * Math.PI / 2; rim.position.x = sd * 0.152; spin.add(rim); }
    // tread mark so spin is visible
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.03, 0.08), new THREE.MeshLambertMaterial({ color: '#555' })); mark.position.y = 0.35; spin.add(mark);
    wheels.push({ pivot, spin, front });
  }
}
// blob shadow under car (extra grounding)
{
  const sh = canvasTex(64, 64, (g, w, h) => { const r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.45)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, h); }, false);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5), new THREE.MeshBasicMaterial({ map: sh, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.06; car.add(m);
}

// ---------------------------------------------------------------- particles (dust, flame)
function puffTex(inner, outer) {
  return canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 31); r.addColorStop(0, inner); r.addColorStop(0.6, outer); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }, false);
}
class Pool {
  constructor(n, tex, additive = false) {
    this.n = n; this.list = [];
    const geo = new THREE.PlaneGeometry(1, 1);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending }), n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    for (let i = 0; i < n; i++) this.list.push({ alive: false, p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, s0: 1, s1: 2 });
    this.cursor = 0;
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion();
  }
  spawn(p, v, max, s0, s1) {
    for (let k = 0; k < this.n; k++) {
      const i = (this.cursor + k) % this.n;
      const o = this.list[i];
      if (!o.alive) { this.cursor = (i + 1) % this.n; o.alive = true; o.p.copy(p); o.v.copy(v); o.life = 0; o.max = max; o.s0 = s0; o.s1 = s1; return; }
    }
  }
  update(dt) {
    const camQ = camera.quaternion;
    for (let i = 0; i < this.n; i++) {
      const o = this.list[i];
      let s = 0;
      if (o.alive) {
        o.life += dt; if (o.life >= o.max) o.alive = false;
        o.p.addScaledVector(o.v, dt); o.v.multiplyScalar(1 - 1.2 * dt); o.v.y += 0.4 * dt;
        const t = o.life / o.max; s = lerp(o.s0, o.s1, t) * (o.alive ? 1 : 0);
        // fade by shrinking at end
        if (t > 0.7) s *= 1 - (t - 0.7) / 0.3;
      }
      this.m4.compose(o.p, camQ, new THREE.Vector3(s, s, s));
      this.mesh.setMatrixAt(i, this.m4);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
function softDustTex() {
  return canvasTex(128, 128, (g) => {
    const blobs = [[64, 66, 40, 0.55], [46, 58, 28, 0.4], [82, 56, 30, 0.4], [60, 84, 26, 0.35], [76, 80, 24, 0.35], [40, 76, 20, 0.3], [90, 72, 20, 0.3]];
    for (const [x, y, r, a] of blobs) {
      const grd = g.createRadialGradient(x, y, 1, x, y, r);
      grd.addColorStop(0, `rgba(214,192,160,${a})`); grd.addColorStop(0.55, `rgba(204,182,150,${a * 0.55})`); grd.addColorStop(1, 'rgba(200,178,146,0)');
      g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    }
    // fade edges fully so no square edge is ever visible
    g.globalCompositeOperation = 'destination-in';
    const m = g.createRadialGradient(64, 64, 30, 64, 64, 63);
    m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = m; g.fillRect(0, 0, 128, 128);
  }, false);
}
const dust = new Pool(110, softDustTex());
const smoke = new Pool(60, puffTex('rgba(90,80,72,0.55)', 'rgba(110,100,92,0.3)'));
const flame = new Pool(50, puffTex('rgba(255,230,140,1)', 'rgba(255,120,20,0.8)'), true);

// ---------------------------------------------------------------- input
const keys = {};
const input = { steer: 0, gas: false, brake: false, boost: false, hand: false };
window.addEventListener('keydown', (e) => { keys[e.code] = true; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); if (e.code === 'KeyR') resetCar(); });
window.addEventListener('keyup', (e) => { keys[e.code] = false; });
const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || new URLSearchParams(location.search).has('touch');
if (isTouch) document.body.classList.add('istouch');
else document.getElementById('help').textContent = 'Steer: ← → / A D · Gas: ↑ / W · Brake: ↓ / S · Handbrake: Space · Boost: Shift · Reset: R';

const touch = { steer: 0, gas: false, brake: false, boost: false };
{
  const joy = document.getElementById('joy'), knob = document.getElementById('knob');
  let jid = null;
  const setKnob = (dx) => { knob.style.transform = 'translateX(' + dx + 'px)'; };
  const upd = (e) => { const r = joy.getBoundingClientRect(); const dx = clamp(e.clientX - (r.left + r.width / 2), -r.width / 2, r.width / 2); touch.steer = dx / (r.width / 2); setKnob(dx * 0.8); };
  joy.addEventListener('pointerdown', (e) => { jid = e.pointerId; joy.setPointerCapture(jid); upd(e); e.preventDefault(); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === jid) upd(e); });
  const end = (e) => { if (e.pointerId === jid) { jid = null; touch.steer = 0; setKnob(0); } };
  joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end);
  for (const [id, key] of [['gas', 'gas'], ['brake', 'brake'], ['boost', 'boost']]) {
    const el = document.getElementById(id);
    const on = (e) => { touch[key] = true; el.classList.add('down'); try { el.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); };
    const off = () => { touch[key] = false; el.classList.remove('down'); };
    el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', off);
  }
}

// ---------------------------------------------------------------- car state / physics
const S = {
  x: 0, z: 0, y: 0, yaw: 0, vx: 0, vz: 0, steer: 0, hint: 0,
  state: 'title', time: 0, gate: 0, nextGate: 0, countdown: 3, finished: false, finishTime: 0,
  boostFuel: 1, slip: 0, wheelSpin: 0, roll: 0, pitch: 0, lat: 0, offroad: false, dist: 0, gear: 1, rpm: 0,
};
function resetCar() {
  const p = P[2];
  S.x = p.x; S.z = p.z; S.yaw = p.h; S.vx = 0; S.vz = 0; S.hint = 2; S.steer = 0;
}
resetCar();

const GEARS = [0, 12, 22, 32, 42, 52];
function physics(dt) {
  const L = locate(S.x, S.z, S.hint); S.hint = L.i; S.lat = L.lat;
  const fx = Math.sin(S.yaw), fz = Math.cos(S.yaw);
  const rx = Math.cos(S.yaw), rz = -Math.sin(S.yaw);
  let vf = S.vx * fx + S.vz * fz;
  let vl = S.vx * rx + S.vz * rz;
  const speed = Math.hypot(S.vx, S.vz);
  const driving = S.state === 'race' || S.state === 'finished';
  let gas = driving && (keys.ArrowUp || keys.KeyW || touch.gas) ? 1 : 0;
  let brake = driving && (keys.ArrowDown || keys.KeyS || touch.brake) ? 1 : 0;
  let steerIn = 0;
  if (AUTO) {
    const j = Math.min(N - 1, L.i + Math.round((7 + speed * 0.45) / DS));
    const tp = P[j];
    const want = Math.atan2(tp.x - S.x, tp.z - S.z);
    let e = want - S.yaw; while (e > Math.PI) e -= 2 * Math.PI; while (e < -Math.PI) e += 2 * Math.PI;
    steerIn = clamp(e * 2.2, -1, 1);
    const aheadC = Math.abs(P[Math.min(N - 1, L.i + Math.round(28 / DS))].curv);
    if (aheadC > 0.02 && speed > 27) { brake = 1; } else brake = 0;
    gas = brake ? 0 : 1;
  }
  // Player left/right is mirrored on screen: the chase camera looks along +Z, so world +X
  // (positive steer / increasing yaw) appears on the LEFT of the screen. Negate player input
  // so joystick/keys LEFT turns the car toward screen left. Auto steer stays in yaw space.
  if (keys.ArrowLeft || keys.KeyA) steerIn += 1;
  if (keys.ArrowRight || keys.KeyD) steerIn -= 1;
  if (Math.abs(touch.steer) > 0.05) steerIn = -touch.steer;
  const hand = driving && (keys.Space || (brake && Math.abs(steerIn) > 0.5 && speed > 12));
  // r28: boost no longer needs GAS held (pressing BOOST alone now pushes the car), KeyB also works,
  // and an emptied tank must refill to 20% before boost can fire again (no sputtering).
  const wantBoost = driving && (keys.ShiftLeft || keys.ShiftRight || keys.KeyB || touch.boost);
  if (S.boostLock && S.boostFuel >= 0.2) S.boostLock = false;
  const boost = wantBoost && !S.boostLock && S.boostFuel > 0.001;
  if (boost) { S.boostFuel = Math.max(0, S.boostFuel - dt * 0.2); if (S.boostFuel <= 0.001) S.boostLock = true; }
  else S.boostFuel = Math.min(1, S.boostFuel + dt * 0.11);
  if (boost) gas = 1;
  S.boosting = boost; S.braking = !!brake; S.hand = !!hand;

  // steering input smoothing
  S.steer = lerp(S.steer, steerIn, 1 - Math.exp(-dt * (Math.abs(steerIn) > Math.abs(S.steer) ? 7 : 10)));
  // off-road
  S.offroad = Math.abs(L.lat) > SHLD + 0.3;
  const gripSurf = S.offroad ? 0.75 : 1;

  // longitudinal
  const maxSpeed = ((S.offroad ? 24 : 47) + (boost ? 15 : 0)) * SPEED_MUL;
  if (gas) vf += (boost ? 26 : 11.5) * (1 - Math.max(0, vf) / maxSpeed) * dt * gripSurf;
  if (brake) { if (vf > 0.5) vf -= 22 * dt; else vf -= 7 * dt; }
  if (!gas && !brake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 2.2 * dt);
  vf -= vf * 0.12 * dt; // drag
  if (S.offroad) vf -= vf * 0.9 * dt;
  vf = clamp(vf, -9, maxSpeed + 2);
  if (S.state === 'finished') vf *= 1 - 0.8 * dt;

  // yaw
  const maxSteer = 0.55 * SPEEDS[SPD].steer / (1 + speed * 0.035);
  const sa = S.steer * maxSteer;
  let yawRate = vf / 2.6 * Math.tan(sa);
  // drift: grip loss when steering hard at speed, or handbrake
  const hard = smooth(0.45, 0.95, Math.abs(S.steer)) * smooth(11, 24, speed);
  let grip = 7.5 * gripSurf;
  grip *= 1 - 0.62 * hard;
  if (hand) { grip *= 0.3; yawRate *= 1.45; vf -= Math.sign(vf) * 4 * dt; }
  if (boost && hard > 0.3) grip *= 0.9;
  // limit yaw to what tyres can do, but allow over-rotation in drift
  const yawMax = (hand || hard > 0.5) ? 2.2 : 1.6;
  yawRate = clamp(yawRate, -yawMax, yawMax);
  // counter-steer stabilisation: none, arcade but controllable
  S.yaw += yawRate * dt;
  // lateral damping
  vl *= Math.exp(-grip * dt);
  // slight push outward from yaw
  vl += -yawRate * vf * 0.12 * dt * 10 * (1 - grip / 8);
  S.slip = Math.abs(vl);

  // recompose with new heading
  const nfx = Math.sin(S.yaw), nfz = Math.cos(S.yaw), nrx = Math.cos(S.yaw), nrz = -Math.sin(S.yaw);
  S.vx = nfx * vf + nrx * vl; S.vz = nfz * vf + nrz * vl;
  S.x += S.vx * dt; S.z += S.vz * dt;
  S.vf = vf; S.speed = Math.hypot(S.vx, S.vz);

  // corridor walls (trees / banks) soft push
  const L2 = locate(S.x, S.z, S.hint);
  const lim = SHLD + 14;
  if (Math.abs(L2.lat) > lim) {
    const p = P[L2.i]; const sgn = Math.sign(L2.lat);
    const over = Math.abs(L2.lat) - lim;
    S.x -= p.nx * sgn * over; S.z -= p.nz * sgn * over;
    const vn = S.vx * p.nx + S.vz * p.nz; if (vn * sgn > 0) { S.vx -= p.nx * vn * 1.3; S.vz -= p.nz * vn * 1.3; }
    S.vx *= 0.97; S.vz *= 0.97;
  }
  // stuck recovery: respawn on the road if barely moving for 2.5 s during the race
  if (S.state === 'race' && S.speed < 6 && Math.abs(S.lat) > SHLD) { S.stuckT = (S.stuckT || 0) + dt; } else S.stuckT = 0;
  if (S.stuckT > 2.0) { const pp = P[L2.i]; S.x = pp.x; S.z = pp.z; S.yaw = Math.atan2(pp.tx, pp.tz); S.vx = pp.tx * 6; S.vz = pp.tz * 6; S.stuckT = 0; cam.init = false; flash('RESPAWN'); }
  // progress
  S.s = L2.s;
  S.dist = Math.max(0, L2.s);

  // gates
  if (S.state === 'race' && S.nextGate < GATES && S.s >= gates[S.nextGate].s) {
    S.nextGate++; S.gate = S.nextGate;
    if (S.nextGate >= GATES) { S.state = 'finished'; S.finished = true; S.finishTime = S.time; showFinish(); }
    else flash('GATE ' + S.nextGate + ' OF ' + GATES);
  }
  if (S.state === 'race') S.time += dt;

  // visuals: wheels, roll
  S.wheelSpin += vf / 0.36 * dt;
  for (const w of wheels) { w.spin.rotation.x = S.wheelSpin; if (w.front) w.pivot.rotation.y = -sa * 1.1; }
  const targetRoll = clamp(yawRate * vf * 0.012, -0.12, 0.12) + (L.i != null ? -Math.tan(P[L.i].bank) * 0.0 : 0);
  S.roll = lerp(S.roll, targetRoll, 1 - Math.exp(-dt * 6));
  const targetPitch = clamp((gas ? -0.015 : 0) + (brake ? 0.03 : 0), -0.05, 0.05);
  S.pitch = lerp(S.pitch, targetPitch, 1 - Math.exp(-dt * 5));

  // gear/rpm for gauge
  let g = 1; while (g < 5 && vf * 2.6 > GEARS[g] * 1.0 && vf > GEARS[g]) g++;
  S.gear = g;
  const lo = GEARS[g - 1], hi = GEARS[g] + 4;
  S.rpm = clamp((vf - lo * 0.8) / (hi - lo * 0.8), 0.08, 1) * (gas ? 1 : 0.85);

  // particles
  const driftAmt = S.slip + (hand ? 3 : 0) + (S.offroad ? speed * 0.12 : 0);
  if (speed > 4 && (driftAmt > 1.6 || gas && speed < 12 && S.offroad)) {
    const rate = clamp(driftAmt * 1.3, 0, 8);
    dustAcc += rate * dt * 4;
    while (dustAcc >= 1) {
      dustAcc -= 1;
      for (const w of [wheels[2], wheels[3]]) {
        const wp = new THREE.Vector3(); w.pivot.getWorldPosition(wp);
        wp.y -= 0.2;
        dust.spawn(wp, new THREE.Vector3(-S.vx * 0.12 + rr(-1.2, 1.2), rr(0.8, 1.8), -S.vz * 0.12 + rr(-1.2, 1.2)), rr(0.9, 1.5), rr(0.9, 1.4), rr(3.2, 4.8));
      }
    }
  }
  if (boost) {
    flameAcc += dt * 60;
    while (flameAcc >= 1.6) {
      flameAcc -= 1.6;
      const ep = new THREE.Vector3(0.42, 0.36, -2.3).applyMatrix4(car.matrixWorld);
      flame.spawn(ep, new THREE.Vector3(-fx * rr(2.5, 4.5) + rr(-0.25, 0.25), rr(-0.1, 0.25), -fz * rr(2.5, 4.5) + rr(-0.25, 0.25)), rr(0.1, 0.18), 0.26, 0.5);
    }
  }
  // tail lights brighten on brake
  for (const m of tailMats) m.emissiveIntensity = brake ? 2.2 : 0.9;
}
let dustAcc = 0, flameAcc = 0;

// ---------------------------------------------------------------- camera
const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), yaw: 0, init: false };
function updateCamera(dt) {
  const speed = S.speed || 0;
  const velYaw = speed > 2 ? Math.atan2(S.vx, S.vz) : S.yaw;
  let target = S.yaw;
  let d = velYaw - S.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
  target = S.yaw + clamp(d, -0.6, 0.6) * 0.55;
  if (!cam.init) { cam.yaw = target; }
  let dy = target - cam.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
  cam.yaw += dy * (1 - Math.exp(-dt * 3.2));
  const portrait = camera.aspect < 1;
  const dist = (portrait ? 7.6 : 7.0) + speed * 0.015;
  const height = (portrait ? 3.0 : 2.7);
  const bx = Math.sin(cam.yaw), bz = Math.cos(cam.yaw);
  const want = new THREE.Vector3(S.x - bx * dist, 0, S.z - bz * dist);
  const gy = terrainH(want.x, want.z, S.hint);
  want.y = Math.max(S.y, gy) + height;
  const lookWant = new THREE.Vector3(S.x + Math.sin(S.yaw) * 7, S.y + 1.0, S.z + Math.cos(S.yaw) * 7);
  {
    const Lc = locate(want.x, want.z, S.hint);
    const limC = SHLD + 3.5;
    if (Math.abs(Lc.lat) > limC) { const pc = P[Lc.i]; const over = Math.abs(Lc.lat) - limC; const sg = Math.sign(Lc.lat); want.x -= pc.nx * sg * over; want.z -= pc.nz * sg * over; }
  }
  if (!cam.init) { cam.pos.copy(want); cam.look.copy(lookWant); cam.init = true; }
  cam.pos.lerp(want, 1 - Math.exp(-dt * 9));
  cam.look.lerp(lookWant, 1 - Math.exp(-dt * 7));
  camera.position.copy(cam.pos);
  camera.lookAt(cam.look);
  { const baseFov = camera.aspect < 1 ? 68 : 58; const wantFov = baseFov + (S.boosting ? 9 : 0) + clamp(((S.speed || 0) * SPEED_MUL) * 0.04, 0, 3);
    if (Math.abs(camera.fov - wantFov) > 0.01) { camera.fov = lerp(camera.fov, wantFov, 1 - Math.exp(-dt * 5)); camera.updateProjectionMatrix(); } }
  // camera roll slight in drift
  camera.rotateZ(clamp(-d * 0.12, -0.06, 0.06));
}

// ---------------------------------------------------------------- camera occlusion: shrink trees that sit between camera and car
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
function updateOccluders() {
  const cp = camera.position;
  for (const im of chunkMeshes) {
    if (!im.userData.tree) continue;
    const bs = im.boundingSphere; if (!bs) continue;
    const hidden = im.userData.hidden;
    const near = bs.center.distanceTo(cp) < bs.radius + 14;
    if (!near && hidden.size === 0) continue;
    let changed = false;
    for (let j = 0; j < im.count; j++) {
      im.getMatrixAt(j, _m);
      const isHidden = hidden.has(j);
      if (isHidden) _m.copy(hidden.get(j));
      _m.decompose(_p, _q, _s);
      // distance from trunk to the camera->car segment (xz)
      const sx = S.x - cp.x, sz = S.z - cp.z; const seg2 = sx * sx + sz * sz || 1;
      let tt = ((_p.x - cp.x) * sx + (_p.z - cp.z) * sz) / seg2;
      const tc = tt; tt = Math.max(0, Math.min(1, tt));
      const qx = cp.x + sx * tt - _p.x, qz = cp.z + sz * tt - _p.z;
      const dLine = Math.hypot(qx, qz);
      const canopy = 8.5 * _s.x;
      const block = tc > -0.15 && tc < 0.92 && dLine < canopy + 1.2 && (_p.y + 5 * _s.y) > cp.y - 2;
      if (block && !isHidden) { hidden.set(j, _m.clone()); const h = _m.clone(); h.compose(_p, _q, new THREE.Vector3(0.0001, 0.0001, 0.0001)); im.setMatrixAt(j, h); changed = true; }
      else if (!block && isHidden) { im.setMatrixAt(j, hidden.get(j)); hidden.delete(j); changed = true; }
    }
    if (changed) im.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- HUD
const $ = (id) => document.getElementById(id);
function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60), ms = Math.floor((t * 1000) % 1000); return m + ':' + String(s).padStart(2, '0') + '.' + String(ms).padStart(3, '0'); }
const paceC = $('paceC'), pg = paceC.getContext('2d');
const gauge = $('gauge'), gg = gauge.getContext('2d');
function nextTurnInfo() {
  const i0 = S.hint;
  // find where curvature grows beyond threshold ahead
  let j = i0;
  while (j < N - 1 && Math.abs(P[j].curv) < 0.006) j++;
  if (j >= N - 1) return null;
  const start = j;
  const sign = Math.sign(P[j].curv);
  let k = j, maxc = 0;
  while (k < N - 1 && Math.sign(P[k].curv) === sign && Math.abs(P[k].curv) > 0.003) { maxc = Math.max(maxc, Math.abs(P[k].curv)); k++; }
  const angle = Math.abs(P[Math.min(k, N - 1)].h - P[start].h);
  const dist = P[start].s - S.s;
  return { sign, maxc, angle, dist, start, end: k, active: dist < 5 };
}
function drawPace() {
  const w = paceC.width, h = paceC.height;
  pg.clearRect(0, 0, w, h);
  const t = nextTurnInfo();
  pg.lineCap = 'round'; pg.lineJoin = 'round';
  pg.strokeStyle = 'rgba(235,240,245,0.92)'; pg.lineWidth = 7;
  pg.beginPath();
  const cx = w / 2;
  if (!t) { pg.moveTo(cx, h - 8); pg.lineTo(cx, 8); pg.stroke(); return; }
  // draw the upcoming road shape from path samples: project relative to car heading
  const i0 = S.hint; const p0 = P[i0];
  const ch = Math.cos(-p0.h), sh = Math.sin(-p0.h);
  const pts = [];
  for (let i = Math.max(0, i0 - 2); i < Math.min(N, i0 + 60); i += 2) {
    const dx = P[i].x - S.x, dz = P[i].z - S.z;
    // rotate so heading is up: local x = right, local z = forward
    const lx = dx * p0.tx * 0 + (dx * Math.cos(p0.h) - dz * Math.sin(p0.h));
    const lz = dx * Math.sin(p0.h) + dz * Math.cos(p0.h);
    pts.push([lx, lz]);
  }
  let maxX = 1; for (const q of pts) maxX = Math.max(maxX, Math.abs(q[0]));
  const sc = Math.min((h - 16) / 90, (w / 2 - 12) / maxX);
  pg.beginPath();
  pts.forEach((q, idx) => { const X = cx + q[0] * sc, Y = h - 8 - q[1] * sc; if (idx === 0) pg.moveTo(X, Y); else pg.lineTo(X, Y); });
  pg.stroke();
  // car marker
  pg.fillStyle = '#f08a2a'; pg.beginPath(); pg.moveTo(cx, h - 16); pg.lineTo(cx - 6, h - 4); pg.lineTo(cx + 6, h - 4); pg.closePath(); pg.fill();
}
function drawGauge() {
  const w = gauge.width, h = gauge.height, cx = w / 2, cy = h - 8, R = 58;
  gg.clearRect(0, 0, w, h);
  const a0 = Math.PI * 1.0, a1 = Math.PI * 2.0;
  const segs = 12;
  for (let k = 0; k < segs; k++) {
    const s0 = a0 + (a1 - a0) * k / segs + 0.02, s1 = a0 + (a1 - a0) * (k + 1) / segs - 0.02;
    gg.beginPath(); gg.arc(cx, cy, R, s0, s1); gg.lineWidth = 16;
    const lit = (k + 0.5) / segs <= S.rpm;
    gg.strokeStyle = k >= segs - 3 ? (lit ? '#e0503a' : 'rgba(120,50,40,.6)') : (lit ? '#f5a623' : 'rgba(90,70,50,.55)');
    gg.stroke();
  }
  gg.fillStyle = '#fff'; gg.font = '900 62px Arial'; gg.textAlign = 'center'; gg.textBaseline = 'alphabetic';
  gg.shadowColor = 'rgba(0,0,0,.5)'; gg.shadowBlur = 4;
  gg.fillText(String(S.gear), cx, cy - 2);
  gg.shadowBlur = 0;
}
let msgT = 0;
function flash(text) { const m = $('msg'); m.textContent = text; m.style.opacity = 1; msgT = 1.2; }
function updateHUD(dt) {
  $('timer').querySelector('.t').textContent = fmtTime(S.state === 'finished' ? S.finishTime : S.time);
  $('timer').querySelector('.g').textContent = S.state === 'finished' ? 'FINISH' : 'GATE ' + Math.min(GATES, S.nextGate + 1) + ' OF ' + GATES;
  $('speedV').textContent = String(Math.round((S.speed || 0) * 2.23694));
  $('distV').textContent = (S.dist / 1609.34).toFixed(2);
  const sf = $('steerFill'); const st = -S.steer; sf.style.left = (st < 0 ? 50 + st * 50 : 50) + '%'; sf.style.width = Math.abs(st) * 50 + '%'; // bar follows screen direction: left input fills left
  $('boostFill').style.width = (S.boostFuel * 100) + '%';
  $('brakeFill').style.width = (S.braking ? 100 : 0) + '%';
  $('iHb').classList.toggle('on', !!S.hand); $('iBo').classList.toggle('on', !!S.boosting);
  drawPace(); drawGauge();
  if (msgT > 0) { msgT -= dt; if (msgT <= 0) $('msg').style.opacity = 0; }
}

// ---------------------------------------------------------------- flow
const overlay = $('overlay');
const NET = { role: null, conn: null, send() {} };
function startCountdown() {
  overlay.classList.add('hidden');
  S.state = 'count'; S.countdown = 3.2; S.time = 0;
}
function showFinish() {
  flash('FINISH!');
  setTimeout(() => {
    overlay.classList.remove('hidden');
    overlay.querySelector('.card').innerHTML = '<h1>FINISH</h1><p>Stage time ' + fmtTime(S.finishTime) + '</p><div class="go" id="againBtn">DRIVE AGAIN</div>';
    $('againBtn').addEventListener('click', restart); $('againBtn').addEventListener('touchend', (e) => { e.preventDefault(); restart(); });
  }, 1400);
}
function restart() { S.nextGate = 0; S.gate = 0; S.finished = false; S.boostFuel = 1; resetCar(); cam.init = false; startCountdown(); }
$('startBtn').addEventListener('click', () => { if (NET.role === 'guest') return; if (NET.role === 'host' && NET.conn) NET.send({ t: 'start' }); if (LOBBY.hosting) { LOBBY.started = true; announce(true); clearInterval(LOBBY.hb); } startCountdown(); });
// r28: menu pickers (map + max speed). Changing a pick reloads with ?map=&speed= so the stage is rebuilt.
{
  const setSel = () => {
    document.querySelectorAll('#mapOpts .opt').forEach((el) => el.classList.toggle('sel', el.dataset.map === MAP));
    document.querySelectorAll('#spdOpts .opt').forEach((el) => el.classList.toggle('sel', el.dataset.speed === SPD));
    $('mapSub').textContent = MAPS[MAP].name + ' · 20 gates · ' + SPEEDS[SPD].name + ' speed';
  };
  setSel();
  const pick = (key) => (e) => {
    const el = e.target.closest('.opt'); if (!el) return;
    if (NET.role === 'guest') { flash('HOST PICKS THE MAP'); return; }
    const u = new URL(location.href); u.searchParams.set(key, el.dataset[key]);
    try { sessionStorage.setItem('rallyReload', '1'); } catch (_) {}
    location.href = u.toString();
  };
  $('mapOpts').addEventListener('click', pick('map'));
  $('spdOpts').addEventListener('click', pick('speed'));
}


// ---------------------------------------------------------------- resize
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 68 : 58;
  camera.updateProjectionMatrix();
  document.body.classList.toggle('landscape', w > h);
}
window.addEventListener('resize', resize); resize();

// ---------------------------------------------------------------- place car on ground
let frameDt = 0.016;
function placeCar() {
  const L = locate(S.x, S.z, S.hint);
  const i = L.i, p = P[i];
  // r28: smooth ground height (interpolated along the track), light suspension smoothing
  const rr0 = roadYAt(L);
  const aLat = Math.abs(L.lat);
  let groundY;
  if (aLat < SHLD) groundY = rr0.y;
  else {
    const w = smooth(SHLD, SHLD + 22, aLat);
    const n = (fbm(S.x * 0.018, S.z * 0.018) - 0.5) * 9 + (fbm(S.x * 0.06, S.z * 0.06) - 0.5) * 1.6;
    const berm = smooth(SHLD, SHLD + 3, aLat) * (1 - smooth(SHLD + 3, SHLD + 9, aLat)) * 0.5;
    const offY = rr0.yc + clamp(L.lat, -SHLD - 2, SHLD + 2) * Math.tan(rr0.bank) + berm + w * n;
    groundY = lerp(rr0.y, offY, smooth(SHLD, SHLD + 0.8, aLat));
  }
  if (S.groundInit == null || Math.abs(groundY - S.groundY) > 3) { S.groundY = groundY; S.groundInit = 1; }
  else S.groundY = lerp(S.groundY, groundY, 1 - Math.exp(-frameDt * 18));
  // light suspension bob: tiny, smooth, speed dependent
  S.suspT = (S.suspT || 0) + frameDt;
  const bob = Math.sin(S.suspT * 9.0) * 0.012 * clamp((S.speed || 0) / 30, 0, 1);
  S.y = S.groundY + bob;
  car.position.set(S.x, S.y, S.z);
  // orientation: yaw + slope pitch + bank roll
  const i2 = Math.min(N - 1, i + 3), i1 = Math.max(0, i - 3);
  const slopeRaw = slopeAt(L);
  S.slopeS = S.slopeS == null ? slopeRaw : lerp(S.slopeS, slopeRaw, 1 - Math.exp(-frameDt * 10));
  const slope = S.slopeS;
  const headDot = Math.sin(S.yaw) * p.tx + Math.cos(S.yaw) * p.tz;
  car.rotation.set(0, 0, 0);
  car.rotation.order = 'YXZ';
  car.rotation.y = S.yaw;
  const bank = Math.abs(L.lat) < SHLD + 2 ? Math.atan(Math.tan(rr0.bank) * (Math.cos(S.yaw) * p.tz + Math.sin(S.yaw) * p.tx)) : 0;
  car.rotation.x = -slope * headDot + S.pitch;
  car.rotation.z = bank;
  body.rotation.z = S.roll + (S.slip > 1 ? -Math.sign(S.steer || 1) * 0.0 : 0);
  body.rotation.y = 0;
  car.updateMatrixWorld();
}

// ---------------------------------------------------------------- loop
let last = performance.now(), fpsAcc = 0, fpsN = 0;
const params = Q;
let AUTO = params.has('auto');
const SIMDT = params.has('simdt') ? parseFloat(params.get('simdt')) : 0;
window.__rally = { car, S, input, touch, keys, start: startCountdown, restart, resetCar, gates, P, renderer, scene, camera, get fps() { return fpsN ? fpsAcc / fpsN : 0; }, setAuto(v) { AUTO = v; }, fpsReset() { fpsAcc = 0; fpsN = 0; }, step: null };
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (SIMDT) dt = SIMDT;
  if (window.__rally.paused) { renderer.render(scene, camera); return; }
  if (S.state === 'count') {
    S.countdown -= dt;
    const c = $('count'); c.style.display = 'block';
    c.textContent = S.countdown > 0.2 ? String(Math.ceil(S.countdown - 0.2)) : 'GO!';
    if (S.countdown <= -0.6) { c.style.display = 'none'; S.state = 'race'; }
  }
  const sub = 2; for (let k = 0; k < sub; k++) physics(dt / sub);
  frameDt = Math.max(dt, 1e-3);
  placeCar();
  // r28b: hide a gate banner while the chase camera passes under/near it (portrait showed it huge across the top)
  for (const g of gates) { const bp = P[g.i]; const dx = bp.x - camera.position.x, dz = bp.z - camera.position.z; g.grp.visible = (dx * dx + dz * dz) > 14 * 14 || Math.abs(bp.z - S.z) + Math.abs(bp.x - S.x) > 14; }
  updateCamera(dt);
  sky.position.copy(camera.position);
  // shadows follow car
  sun.target.position.set(S.x, S.y, S.z);
  sun.position.set(S.x + SUN_DIR.x * 120, S.y + SUN_DIR.y * 120, S.z + SUN_DIR.z * 120);
  updateOccluders();
  dust.update(dt); smoke.update(dt); flame.update(dt);
  if (NETX.tick) NETX.tick(dt);
  updateHUD(dt);
  renderer.render(scene, camera);
  if (dt > 0) { fpsAcc += 1 / dt; fpsN++; }
}
placeCar(); updateCamera(0.016);
requestAnimationFrame(frame);
if (params.has('autostart')) { startCountdown(); S.countdown = 0.1; }

// ---------------------------------------------------------------- r28 online (PeerJS WebRTC, public broker)
const NETX = NET;
Object.assign(NETX, { peer: null, remote: null, buf: [], lastSend: 0, myFinish: null, theirFinish: null, connected: false, started: false });
function netBox(html) { $('netBox').innerHTML = html; }
function netStat(t) { const e = $('netStat'); if (!t) { e.style.display = 'none'; return; } e.style.display = 'block'; e.textContent = t; }
function loadPeerLib() {
  return new Promise((res, rej) => {
    if (window.Peer) return res();
    const sc = document.createElement('script');
    sc.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
    let done = false;
    sc.onload = () => { done = true; window.Peer ? res() : rej(new Error('no Peer')); };
    sc.onerror = () => { done = true; rej(new Error('load failed')); };
    document.head.appendChild(sc);
    setTimeout(() => { if (!done) rej(new Error('timeout')); }, 10000);
  });
}
function makeGhost() {
  const g = car.clone(true);
  const remap = new Map();
  g.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (m && m.color && !remap.has(m)) { const c = m.clone(); const h = {}; c.color.getHSL(h); if (h.s > 0.45 && (h.h < 0.05 || h.h > 0.95)) c.color.set('#2f6fe0'); remap.set(m, c); }
    if (m && remap.has(m)) o.material = remap.get(m);
  });
  g.visible = false; scene.add(g);
  return g;
}
NETX.send = (msg) => { try { if (NETX.conn && NETX.conn.open) NETX.conn.send(msg); } catch (_) {} };
function setupConn(conn) {
  // 28B fix: guest reloads to match the host's map and reconnects. Replace the stored
  // connection with the new one and close the old one; ignore close/error from stale connections.
  const old = NETX.conn;
  NETX.conn = conn;
  if (old && old !== conn) { NETX.connected = false; NETX.buf.length = 0; try { old.close(); } catch (_) {} }
  const stale = () => NETX.conn !== conn;
  conn.on('open', () => {
    if (stale()) return;
    NETX.connected = true;
    netStat('ONLINE');
    if (NETX.role === 'host') {
      if (NETX.authorized) { NETX.send({ t: 'cfg', map: MAP, speed: SPD }); netBox('Friend reconnected. Tap START.'); }
      else netBox('Someone is joining…');
    } else { NETX.send({ t: 'hello', pw: NETX.joinPw || '' }); netBox('Connected to host. Checking…'); }
  });
  conn.on('data', (m) => {
    if (stale()) return;
    if (!m || !m.t) return;
    if (m.t === 'hello' && NETX.role === 'host') {
      if (LOBBY.pw && (m.pw || '') !== LOBBY.pw && !NETX.authorized) {
        try { conn.send({ t: 'needpw', wrong: !!(m.pw) }); } catch (_) {}
        return;
      }
      NETX.authorized = true;
      LOBBY.players = 2;
      announce(false);
      try { conn.send({ t: 'cfg', map: MAP, speed: SPD }); } catch (_) {}
      netBox('Friend joined! Tap START.');
      return;
    }
    if (m.t === 'needpw' && NETX.role === 'guest') {
      NETX.connected = false; clearTimeout(NETX.joinTo);
      try { conn.close(); } catch (_) {}
      $('pwAsk').style.display = 'block';
      netBox(m.wrong ? '<b>Wrong password.</b> Try again.' : 'This race has a password.');
      return;
    }
    if (m.t === 'cfg' && NETX.role === 'guest') {
      NETX.connected = true; clearTimeout(NETX.joinTo);
      if (m.map !== MAP || m.speed !== SPD) {
        try { sessionStorage.setItem('rallyRejoin', NETX.peerId || ''); sessionStorage.setItem('rallyRejoinPw', NETX.joinPw || ''); } catch (_) {}
        const u = new URL(location.href); u.searchParams.set('map', m.map); u.searchParams.set('speed', m.speed);
        location.href = u.toString(); return;
      }
      NETX.send({ t: 'ready' });
    } else if (m.t === 'ready') {
      netBox('Friend ready on ' + MAPS[MAP].name + '. Tap START.');
    } else if (m.t === 'start') {
      NETX.theirFinish = null; NETX.myFinish = null;
      overlay.classList.add('hidden');
      restart2();
    } else if (m.t === 's') {
      NETX.buf.push({ rt: performance.now(), x: m.x, z: m.z, y: m.y, yaw: m.yaw });
      if (NETX.buf.length > 30) NETX.buf.shift();
      NETX.prog = m.s;
    } else if (m.t === 'fin') {
      NETX.theirFinish = m.time;
      if (NETX.myFinish != null) showRaceResult();
    } else if (m.t === 'again') {
      // host restarted
    }
  });
  conn.on('close', () => { if (stale()) return; NETX.connected = false; netStat('RIVAL LEFT'); flash('FRIEND DISCONNECTED — SOLO'); if (NETX.remote) NETX.remote.visible = false; });
  conn.on('error', () => { if (stale()) return; NETX.connected = false; netStat('OFFLINE'); });
}
function restart2() { S.nextGate = 0; S.gate = 0; S.finished = false; S.boostFuel = 1; S.boostLock = false; resetCar(); cam.init = false; S.state = 'count'; S.countdown = 3.2; S.time = 0; }
function failOnline(why) {
  NETX.role = null; netStat('');
  netBox('<b>Online unavailable</b> (' + why + '). You can still play solo — tap START.');
}

// ---------------------------------------------------------------- online lobby (no codes): public ntfy.sh pub/sub over WSS, PeerJS for the race link
const LOBBY_TOPIC = 'hardpack-rally-v1-lobby';
const LOBBY = { ws: null, ok: false, entries: new Map(), hosting: false, hostId: null, name: '', pw: '', hb: null, closed: false, players: 1 };
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8))).map((b) => b.toString(16).padStart(2, '0')).join('');
function lobbyConnect() {
  return new Promise((resolve) => {
    if (LOBBY.ws && LOBBY.ok) return resolve(true);
    let done = false;
    let ws;
    try { ws = new WebSocket('wss://ntfy.sh/' + LOBBY_TOPIC + '/ws'); } catch (e) { return resolve(false); }
    LOBBY.ws = ws;
    const to = setTimeout(() => { if (!done) { done = true; resolve(false); } }, 8000);
    ws.onopen = () => { LOBBY.ok = true; lobbyStateText(''); if (!done) { done = true; clearTimeout(to); resolve(true); } lobbyPoll(); };
    ws.onmessage = (ev) => { try { const m = JSON.parse(ev.data); if (m.event === 'message' && m.message) lobbyIn(JSON.parse(m.message)); } catch (_) {} };
    ws.onclose = () => { LOBBY.ok = false; if (!done) { done = true; clearTimeout(to); resolve(false); } setTimeout(lobbyConnect, 5000); };
    ws.onerror = () => {};
  });
}
async function lobbyPublish(obj, cache = true) {
  try {
    await fetch('https://ntfy.sh/' + LOBBY_TOPIC, { method: 'POST', body: JSON.stringify(obj), headers: cache ? {} : { Cache: 'no' }, keepalive: true });
    return true;
  } catch (_) { return false; }
}
async function lobbyPoll() {
  try {
    const r = await fetch('https://ntfy.sh/' + LOBBY_TOPIC + '/json?poll=1&since=10m');
    const txt = await r.text();
    for (const line of txt.split('\n')) { if (!line.trim()) continue; try { const m = JSON.parse(line); if (m.event === 'message' && m.message) lobbyIn(JSON.parse(m.message)); } catch (_) {} }
  } catch (_) { lobbyStateText('Lobby unavailable — solo play still works'); }
}
function lobbyIn(e) {
  if (!e || !e.id) return;
  if (e.closed) LOBBY.entries.delete(e.id);
  else LOBBY.entries.set(e.id, { ...e, seen: Date.now() });
  renderLobby();
}
function lobbyStateText(t) { const el = $('lobbyState'); if (el) el.textContent = t || ''; }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function renderLobby() {
  const list = $('raceList'); if (!list) return;
  const now = Date.now();
  const rows = [...LOBBY.entries.values()].filter((e) => now - (e.ts || 0) < 14000 && e.id !== LOBBY.hostId && !e.started && (e.players || 1) < 2);
  if (!rows.length) { list.innerHTML = '<div class="empty">' + (LOBBY.ok ? 'No open races right now. Host one!' : 'Connecting to lobby…') + '</div>'; return; }
  list.innerHTML = rows.map((e) => '<div class="race" data-id="' + esc(e.id) + '"><span class="lk">' + (e.locked ? '🔒' : '') + '</span><span class="nm">' + esc(e.name || 'Racer') + '<br><span class="meta">' + esc((MAPS[e.map] || MAPS.forest).name) + ' · ' + esc((SPEEDS[e.speed] || SPEEDS.normal).name) + '</span></span><span class="pl">' + (e.players || 1) + '/2</span></div>').join('');
}
setInterval(renderLobby, 2000);

function announce(closed = false) {
  if (!LOBBY.hostId) return;
  const msg = { id: LOBBY.hostId, name: LOBBY.name, map: MAP, speed: SPD, players: LOBBY.players, locked: !!LOBBY.pw, ts: Date.now(), closed: !!closed, started: !!LOBBY.started };
  lobbyPublish(msg, !closed);
}
window.addEventListener('pagehide', () => { if (LOBBY.hosting) announce(true); });

async function hostGame() {
  netBox('Opening your race…');
  try { await loadPeerLib(); } catch (e) { return failOnline('no connection to server'); }
  const lobbyOk = await lobbyConnect();
  const typed = ($('nameIn').value || '').trim().slice(0, 14);
  LOBBY.name = typed || ('Racer ' + (1000 + Math.floor(Math.random() * 9000)));
  LOBBY.pw = ($('pwIn').value || '').trim();
  const peerId = 'hpr28-' + rid();
  LOBBY.hostId = peerId;
  NETX.role = 'host'; NETX.peerId = peerId;
  try {
    const peer = new Peer(peerId, { debug: 0 });
    NETX.peer = peer;
    const to = setTimeout(() => { if (!peer.open) { try { peer.destroy(); } catch (_) {} failOnline('timeout'); } }, 12000);
    peer.on('open', () => {
      clearTimeout(to);
      LOBBY.hosting = true; LOBBY.players = 1; LOBBY.started = false;
      $('hostForm').style.display = 'none';
      netBox('Your race is open' + (LOBBY.pw ? ' 🔒' : '') + '. Waiting for someone to join from the list…');
      if (!lobbyOk) netBox('Race opened, but the lobby list is unavailable, so others may not see it. You can still play solo.');
      announce(false);
      clearInterval(LOBBY.hb); LOBBY.hb = setInterval(() => { if (LOBBY.hosting && !LOBBY.started && LOBBY.players < 2) announce(false); }, 4000);
    });
    peer.on('connection', (c) => setupConn(c));
    peer.on('error', (e) => { if (!peer.open) { clearTimeout(to); failOnline(e.type || 'error'); } });
  } catch (e) { failOnline('error'); }
}

async function joinRace(id, pw) {
  netBox('Joining…');
  try { await loadPeerLib(); } catch (e) { return failOnline('no connection to server'); }
  NETX.role = 'guest'; NETX.peerId = id; NETX.joinPw = pw || '';
  $('startBtn').style.opacity = 0.45;
  try {
    if (NETX.peer && NETX.peer.open) { const c = NETX.peer.connect(id, { reliable: true }); setupConn(c); armJoinTimeout(); return; }
    const peer = new Peer({ debug: 0 });
    NETX.peer = peer;
    peer.on('open', () => { const c = peer.connect(id, { reliable: true }); setupConn(c); armJoinTimeout(); });
    peer.on('error', (e) => { if (!NETX.connected) failOnline(e.type === 'peer-unavailable' ? "That race is no longer open." : (e.type || 'error')); $('startBtn').style.opacity = 1; });
  } catch (e) { failOnline('error'); }
}
function armJoinTimeout() {
  clearTimeout(NETX.joinTo);
  NETX.joinTo = setTimeout(() => { if (!NETX.connected) { failOnline("Couldn't connect to the host (timeout). Try again."); $('startBtn').style.opacity = 1; } }, 12000);
}


$('hostBtn').addEventListener('click', hostGame);
$('raceList').addEventListener('click', (e) => {
  const row = e.target.closest('.race'); if (!row) return;
  const ent = LOBBY.entries.get(row.dataset.id); if (!ent) return;
  NETX.pendingJoin = ent.id;
  if (ent.locked) { $('pwAsk').style.display = 'block'; $('pwJoin').value = ''; $('pwJoin').focus(); netBox('This race has a password.'); return; }
  $('pwAsk').style.display = 'none';
  joinRace(ent.id, '');
});
$('pwGo').addEventListener('click', () => { if (NETX.pendingJoin) joinRace(NETX.pendingJoin, ($('pwJoin').value || '').trim()); });
$('pwCancel').addEventListener('click', () => { $('pwAsk').style.display = 'none'; netBox(''); });
try {
  const rj = sessionStorage.getItem('rallyRejoin');
  if (rj) { const pw = sessionStorage.getItem('rallyRejoinPw') || ''; sessionStorage.removeItem('rallyRejoin'); sessionStorage.removeItem('rallyRejoinPw'); joinRace(rj, pw); }
} catch (_) {}
lobbyConnect().then((ok) => { if (!ok) lobbyStateText('(lobby unavailable)'); });

function showRaceResult() {
  const me = NETX.myFinish, th = NETX.theirFinish;
  const won = th == null ? null : me <= th;
  const txt = th == null ? 'You finished ' + fmtTime(me) + '. Waiting for friend…' : (won ? 'YOU WIN!' : 'FRIEND WINS') + '<br>You ' + fmtTime(me) + ' · Friend ' + fmtTime(th);
  overlay.classList.remove('hidden');
  overlay.querySelector('.card').innerHTML = '<h1>' + (th == null ? 'FINISH' : won ? 'YOU WIN!' : 'YOU LOSE') + '</h1><p>' + txt + '</p>' + (NETX.role === 'host' ? '<div class="go" id="againBtn">RACE AGAIN</div>' : '<p>Waiting for host…</p>');
  const a = $('againBtn'); if (a) a.addEventListener('click', () => { NETX.send({ t: 'start' }); NETX.theirFinish = null; NETX.myFinish = null; overlay.classList.add('hidden'); restart2(); });
}
// hook finish
const _showFinish = showFinish;
showFinish = function () {
  if (!NETX.connected) return _showFinish();
  NETX.myFinish = S.finishTime;
  NETX.send({ t: 'fin', time: S.finishTime });
  flash('FINISH!');
  setTimeout(showRaceResult, 800);
};
NETX.tick = (dt) => {
  if (!NETX.connected) return;
  if (!NETX.remote) NETX.remote = makeGhost();
  const now = performance.now();
  if (now - NETX.lastSend > 50) {
    NETX.lastSend = now;
    NETX.send({ t: 's', x: +S.x.toFixed(2), z: +S.z.toFixed(2), y: +S.y.toFixed(2), yaw: +S.yaw.toFixed(3), s: +(S.s || 0).toFixed(0) });
  }
  const b = NETX.buf;
  if (b.length) {
    const rt = now - 100;
    let a = b[0], c = b[b.length - 1], f = 1;
    for (let k = 0; k < b.length - 1; k++) { if (b[k].rt <= rt && b[k + 1].rt >= rt) { a = b[k]; c = b[k + 1]; f = (rt - a.rt) / Math.max(1, c.rt - a.rt); break; } }
    if (rt > c.rt) { a = c; f = 0; }
    const g = NETX.remote; g.visible = true;
    g.position.set(lerp(a.x, c.x, f), lerp(a.y, c.y, f), lerp(a.z, c.z, f));
    let dy = c.yaw - a.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    g.rotation.order = 'YXZ'; g.rotation.y = a.yaw + dy * f;
    const rv = $('rival'); rv.style.display = 'block';
    const gap = (NETX.prog || 0) - (S.s || 0);
    rv.textContent = 'RIVAL ' + (gap > 3 ? '+' + Math.round(gap) + ' m ahead' : gap < -3 ? Math.round(-gap) + ' m behind' : 'neck and neck');
  }
};
window.__net = NETX;
