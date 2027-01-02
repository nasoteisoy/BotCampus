/* The 3D world: sea, sky, ships, aircraft, effects. Everything is modelled in code.
   Models face -z. Deck coordinates are (s = starboard, y = up, f = forward). */
const World = (() => {
'use strict';
const { SHIP, AIR, clamp, wrap, dist, LAUNCH_GAP, LAUNCH_LEAD, ROLL, LAND_GAP, LAND_GLIDE } = Sim;
const DECK = 18.3, SUN = new THREE.Vector3(.62, .42, -.66).normalize();
const C = { hor: '#dfd5bd', zen: '#2c6f9e', deep: '#073845', sun: '#fff0cf' };
let R, scene, cam, ocean, sky, sunL, nTex, puffTex, foamTex, trackTex, T = 0, fog = .00011, quality = 1;
const ships = new Map(), planes = new Map(), squads = new Map(), tors = new Map(), picks = new Map();
let rate = {}, islG = null, wxG = [], clouds, view = null, viewAt = 0, seenEv = 0;
const camS = { mode: 'orbit', yaw: 2.55, pitch: .2, dist: 330, aim: null, shake: 0 };
const lin = h => new THREE.Color(h);
const sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

/* ---------- model building ---------- */
class Build { // merges painted parts into one mesh
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(g, col, m) {
    if (g.index) g = g.toNonIndexed(); if (m) g.applyMatrix4(m);
    const c = lin(col), P = g.attributes.position.array, N = g.attributes.normal.array;
    for (let i = 0; i < P.length; i++) { this.p.push(P[i]); this.n.push(N[i]); }
    for (let i = 0; i < P.length / 3; i++) this.c.push(c.r, c.g, c.b);
    return this;
  }
  at(g, col, s, y, f, rx, ry, rz) { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)); m.setPosition(s, y, -f); return this.add(g, col, m); }
  box(w, h, l, s, y, f, col, ry) { return this.at(new THREE.BoxGeometry(w, h, l), col, s, y, f, 0, ry); }
  cyl(a, b, h, s, y, f, col, n, rx, rz) { return this.at(new THREE.CylinderGeometry(a, b, h, n || 8), col, s, y, f, rx, 0, rz); }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); return g; }
}
const PAL = {
  own: { hull: '#5d7487', dark: '#3c4f60', sup: '#7e94a4', lite: '#a3b3bd', deck: '#566873', boot: '#22282c' },
  foe: { hull: '#6f6a5f', dark: '#47433b', sup: '#8b8678', lite: '#aaa493', deck: '#8a6f4c', boot: '#4b2420' }
};
function hull(B, len, beam, H, col, boot, stern) {
  const N = 22, rows = [], prof = u => u > .25 ? Math.pow(Math.max(0, 1 - Math.pow((u - .25) / .75, 1.9)), .8) : u < -.55 ? 1 - (stern || .35) * Math.pow((-.55 - u) / .45, 1.6) : 1;
  for (let i = 0; i <= N; i++) {
    const u = -1 + 2 * i / N, k = prof(u), fl = u > .3 ? (u - .3) / .7 : 0, L = len / 2;
    const pt = (w, y, rake) => [w * beam / 2, y, -(u * (L - 6) + rake * (u > 0 ? u * u : -u * u * .4))];
    rows.push([pt(k * .7, -7, 0), pt(k * .94, 1.6, 2), pt(k * .96, 1.61, 2), pt(Math.min(1, k + fl * .22 * (1 - k * .2)), H, 6)]);
  }
  const tri = (a, b, c, col2) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); g.computeVertexNormals(); B.add(g, col2); };
  const mir = p => [-p[0], p[1], p[2]];
  for (let i = 0; i < N; i++) for (let j = 0; j < 3; j++) {
    const a = rows[i][j], b = rows[i + 1][j], c = rows[i + 1][j + 1], d = rows[i][j + 1], col2 = j ? col : boot;
    tri(a, b, c, col2); tri(a, c, d, col2); tri(mir(b), mir(a), mir(c), col2); tri(mir(c), mir(a), mir(d), col2);
  }
  for (let j = 0; j < 3; j++) { const a = rows[0][j], d = rows[0][j + 1]; tri(a, d, mir(d), j ? col : boot); tri(a, mir(d), mir(a), j ? col : boot); }
  const top = []; for (let i = 0; i < N; i++) { const a = rows[i][3], b = rows[i + 1][3]; top.push([a, b, mir(b)], [a, mir(b), mir(a)]); }
  return top.map(t => t); // deck triangles, painted by the caller
}
function paintDeck(B, tris, col) { for (const t of tris) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(t.flat(), 3)); g.computeVertexNormals(); B.add(g, col); } }
function turret(B, f, y, s, n, dir, P) {
  B.cyl(4.6 * s, 4.9 * s, 2.4 * s, 0, y, f, P.dark, 14); B.box(8 * s, 3 * s, 9 * s, 0, y + 2.4 * s, f, P.sup);
  for (let i = 0; i < n; i++) B.cyl(.34 * s, .42 * s, 11 * s, (i - (n - 1) / 2) * 2.1 * s, y + 2.9 * s, f + dir * 9 * s, P.dark, 6, Math.PI / 2 - dir * .07);
}
function tub(B, s, y, f, P) { B.cyl(2.3, 1.8, 1.4, s, y, f, P.sup, 9); B.cyl(.16, .2, 3.6, s + .4, y + 1.7, f, P.dark, 5, .7, s > 0 ? -.5 : .5); B.cyl(.16, .2, 3.6, s - .4, y + 1.7, f, P.dark, 5, .7, s > 0 ? -.5 : .5); }
function mast(B, f, y, h, P) { B.cyl(.35, .6, h, 0, y + h / 2, f, P.dark, 6); B.box(7, .3, .3, 0, y + h * .7, f, P.dark); B.box(4.4, 2.6, .25, 0, y + h * .95, f, P.dark); }

function deckTex(foe) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 288; const x = c.getContext('2d'); x.scale(2, 2);
  x.fillStyle = foe ? '#9a7d57' : '#5f7480'; x.fillRect(0, 0, 1024, 144);
  for (let i = 0; i < 1024; i += 4) { const v = Math.random(); x.fillStyle = `rgba(${v > .5 ? '255,245,220' : '0,8,16'},${Math.random() * .1})`; x.fillRect(i, 0, 4, 144); }
  for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(20,20,20,${Math.random() * .07})`; x.fillRect(120 + Math.random() * 760, 50 + Math.random() * 44, 40 + Math.random() * 120, 2 + Math.random() * 3); }
  const W = foe ? '#f3e9d2' : '#e9ecea';
  x.strokeStyle = 'rgba(15,22,28,.75)'; x.lineWidth = 2; for (const [u, w, s] of [[190, 60, 44], [560, 62, 24], [800, 60, 44]]) x.strokeRect(u, s, w, 56);
  x.strokeStyle = 'rgba(12,16,20,.6)'; x.lineWidth = 1; for (let i = 0; i < 10; i++) { x.beginPath(); x.moveTo(120 + i * 30, 12); x.lineTo(120 + i * 30, 132); x.stroke(); }
  x.fillStyle = W; x.globalAlpha = .9; for (let u = 260; u < 940; u += 34) x.fillRect(u, 70, 20, 4); x.fillRect(40, 16, 930, 2); x.fillRect(40, 126, 930, 2);
  if (foe) { x.fillStyle = '#b6382c'; for (let i = 0; i < 6; i++) x.fillRect(22 + i * 15, 12, 7, 120); }
  else { for (let i = 0; i < 6; i++) x.fillRect(22 + i * 15, 12, 7, 120); }
  x.save(); x.translate(948, 72); x.rotate(Math.PI / 2); x.font = '700 82px "Saira Stencil One",Arial Black,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(foe ? '4' : '9', 0, 4); x.restore();
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; return t;
}
const matV = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 18, specular: 0x222222, side: THREE.DoubleSide, flatShading: false });
const cache = {};
function shipModel(type, foe) {
  const key = type + foe; if (cache[key]) return cache[key].clone();
  const P = foe ? PAL.foe : PAL.own, B = new Build(), g = new THREE.Group(), d = SHIP[type] || { len: type === 'cve' ? 142 : 128, beam: type === 'cve' ? 22 : 19 };
  const dk = foe ? '#7d6747' : '#6d7f89';
  if (type === 'cv' || type === 'cve') {
    const k = type === 'cv' ? 1 : .58, L = 244 * k, W = 34 * (k === 1 ? 1 : .72), H = DECK * (k === 1 ? 1 : .8);
    paintDeck(B, hull(B, L - 6, 29 * (k === 1 ? 1 : .75), H * .62, P.hull, P.boot), P.dark);
    B.box(W * .8, H * .36, L * .8, 0, H * .8, -4, P.dark); // hangar
    for (let i = -7; i < 8; i++) for (const s of [-1, 1]) { B.box(.8, H * .36, 1.4, s * W * .42, H * .8, i * L / 18, P.hull); if (i % 2) B.box(.5, H * .24, L / 24, s * W * .405, H * .8, i * L / 18 + L / 36, '#161c21'); }
    for (const s of [-1, 1]) for (let i = 0; i < (k === 1 ? 9 : 4); i++) { const f = (i - (k === 1 ? 4 : 1.5)) * 24; if (s > 0 && Math.abs(f - 12) < 40) continue; B.box(5, .5, 13, s * (W / 2 + 1.6), H - 2.2, f, P.sup); tub(B, s * (W / 2 + 2), H - 1.2, f - 3, P); tub(B, s * (W / 2 + 2), H - 1.2, f + 3, P); }
    B.box(W, 1.1, L - 12, 0, H - .62, 0, P.dark);
    // island
    const is = W / 2 - 2.4, kk = k === 1 ? 1 : .6, by = H, I = (w, h, l, s, y, f, c2) => B.box(w * kk, h * kk, l * kk, is + s * kk, by + y * kk, 12 + f * kk, c2);
    I(6.5, 8, 44, 0, 4, 0, P.sup); I(6, 5, 18, 0, 10.5, 12, P.sup); I(7.6, 1, 20, 0, 13.3, 12, P.lite); I(5, 4, 11, 0, 15.8, 12, P.sup); I(6.4, .8, 13, 0, 18, 12, P.lite);
    for (let i = 0; i < 6; i++) I(.3, 1.3, 1.5, -3.1, 11.6, 6 + i * 2.4, '#121a20'); for (let i = -1; i < 2; i++) I(1.4, 1.3, .3, i * 1.8, 11.6, 21.1, '#121a20');
    I(5.6, 14, 15, 0, 14, -9, P.hull); I(5.8, 1.6, 15.4, 0, 21, -9, '#20262a');
    B.cyl(.3 * kk, .6 * kk, 22 * kk, is, by + 27 * kk, 12 + 7 * kk, P.dark, 6); I(6.4, 3.6, .4, 0, 33, 7.5, P.dark); I(8, .3, .3, 0, 27, 7, P.dark); I(3.2, 3.2, .4, 0, 38.5, 7, P.dark);
    if (k === 1) { for (const [f, di] of [[42, 1], [34, 1], [-24, -1], [-32, -1]]) { B.box(4.6, 2.6, 5, is, by + 1.6 + (Math.abs(f) < 35 ? 3 : 0), f + 8, P.sup); for (const s of [-.8, .8]) B.cyl(.25, .3, 7, is + s, by + 2.2 + (Math.abs(f) < 35 ? 3 : 0), f + 8 + di * 5, P.dark, 5, Math.PI / 2 - di * .15); } B.box(1, 1, 12, is - 2, by + 6, -44, '#b58a2c'); }
    const w = W / 2, l = (L - 2) / 2, s = new THREE.Shape(); s.moveTo(-w * .9, -l); s.lineTo(w * .9, -l); s.lineTo(w, -l + 8); s.lineTo(w, l - 22); s.quadraticCurveTo(w, l - 3, w * .55, l); s.lineTo(-w * .55, l); s.quadraticCurveTo(-w, l - 3, -w, l - 22); s.lineTo(-w, -l + 8);
    const G = new THREE.ShapeGeometry(s, 8), pa = G.attributes.position, uv = G.attributes.uv; for (let i = 0; i < pa.count; i++) uv.setXY(i, (pa.getY(i) + l) / (2 * l), 1 - (pa.getX(i) + w) / (2 * w));
    G.rotateX(-Math.PI / 2); const top = new THREE.Mesh(G, new THREE.MeshPhongMaterial({ map: deckTex(foe), shininess: 6, specular: 0x111111 })); top.position.y = H; top.receiveShadow = true; g.add(top);
  } else if (type === 'dd') {
    const t = hull(B, d.len, d.beam, 6.5, P.hull, P.boot); paintDeck(B, t, dk);
    B.box(8, 3, 46, 0, 8, 2, P.sup); B.box(7, 6, 13, 0, 12, 20, P.sup); B.box(7.6, .8, 14, 0, 15.4, 20, P.lite); B.box(5, 3, 6, 0, 17, 20, P.sup); B.box(5.6, 1, .3, 0, 13.6, 26.7, '#121a20');
    for (const f of [5, -12]) { B.cyl(2, 2.4, 9, 0, 13, f, P.hull, 12); B.cyl(2.05, 2.05, 1, 0, 17.5, f, '#20262a', 12); } mast(B, 14, 16, 15, P);
    for (const [f, y, q] of [[40, 7, 1], [31, 9.4, 1], [-28, 9.2, -1], [-38, 7, -1]]) turret(B, f, y, .5, 1, q, P); for (const s of [-4, 4]) { tub(B, s, 9.6, -2, P); tub(B, s, 9.6, -20, P); }
  } else if (type === 'ca' || type === 'bb') {
    const b = type === 'bb', t = hull(B, d.len, d.beam, b ? 9 : 8, P.hull, P.boot); paintDeck(B, t, dk); const y = b ? 9 : 8, k = b ? 1.25 : 1, W = d.beam;
    B.box(W * .66, 4, d.len * .36, 0, y + 2, -2, P.sup); B.box(W * .5, 9 * k, 20 * k, 0, y + 7 * k, 18 * k, P.sup); B.box(W * .56, 1, 21 * k, 0, y + 11.5 * k, 18 * k, P.lite); B.box(W * .34, 8 * k, 11 * k, 0, y + 15 * k, 17 * k, P.sup); B.box(W * .36, 1.3, .3, 0, y + 10 * k, 28.2 * k, '#121a20'); B.cyl(3, 3, 2, 0, y + 20 * k, 17 * k, P.lite, 12); B.box(9 * k, 1.2, 2, 0, y + 21 * k, 17 * k, P.dark);
    for (const f of b ? [-3] : [0, -17]) { B.cyl(3.3 * k, 3.8 * k, 15 * k, 0, y + 9 * k, f, P.hull, 14); B.cyl(3.35 * k, 3.35 * k, 1.4, 0, y + 16.6 * k, f, '#20262a', 14); } B.box(W * .4, 7 * k, 11 * k, 0, y + 6 * k, -25 * k, P.sup); mast(B, 12 * k, y + 18 * k, 16 * k, P); mast(B, -24 * k, y + 8 * k, 16 * k, P);
    const F = b ? [[66, 2, 1], [47, 5.5, 1], [-56, 2, -1]] : [[56, 2, 1], [42, 5, 1], [-46, 2, -1]]; for (const [f, h, q] of F) turret(B, f, y + h - 1, b ? 1.5 : 1.02, 3, q, P); if (!b) { }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { tub(B, s * W * .4, y + 2, -22 + i * 13, P); }
  } else { // repair ship and freighter
    const t = hull(B, d.len, d.beam, 9, type === 'ar' ? P.hull : '#4b4f4b', P.boot, .5); paintDeck(B, t, dk);
    B.box(14, 7, 24, 0, 12, type === 'ar' ? -6 : -8, P.lite); B.box(11, 4, 15, 0, 17, type === 'ar' ? -4 : -6, P.sup); B.cyl(2.6, 2.8, 11, 0, 21, -14, P.hull, 12); B.cyl(2.7, 2.7, 2, 0, 24, -14, type === 'ar' ? '#c9cfd0' : '#8f3a2c', 12);
    for (const f of [44, 20, -36]) { B.cyl(.6, .9, 22, 0, 20, f, '#b5a98a', 6); for (const s of [-1, 1]) B.cyl(.25, .3, 18, s * 4, 20, f + 6, '#b5a98a', 5, .8, s * .3); B.box(9, 1.6, 10, 0, 10, f + 9, '#57605f'); }
  }
  const m = new THREE.Mesh(B.geo(), matV); m.castShadow = m.receiveShadow = true; g.add(m); cache[key] = g; return g.clone();
}

function planeModel(type, foe) {
  const key = 'p' + type + foe; if (!cache[key]) {
    const B = new Build(), a = foe ? '#5c6b46' : '#3f6280', b = foe ? '#b9bba6' : '#c3cdd1', glass = '#16242e', mk = foe ? '#b6382c' : '#f0f2ee';
    const S = { ftr: [8.6, 11, .95], fbm: [10, 12.4, 1.05], tor: [11.4, 15.6, 1.2], div: [10, 12.8, 1.05], rec: [10, 12.4, .95] }[type], [L, W, r] = S;
    const pr = [[0, .5], [.06, .92], [.2, 1], [.45, .95], [.75, .5], [1, .14]].map(([u, k]) => new THREE.Vector2(k * r, u * L)), fu = new THREE.LatheGeometry(pr, 10); fu.rotateX(Math.PI / 2); B.at(fu, a, 0, 0, L * .42);
    B.cyl(r * 1.0, r * .86, 1.3, 0, 0, L * .42 - .4, foe ? '#2c2f2c' : b, 12, Math.PI / 2);
    const wing = (w, ch, th, y, f, di, col, sw) => { for (const s of [-1, 1]) { const g = new THREE.BoxGeometry(w / 2, th, ch), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const o = (p.getX(i) * s + w / 4) / (w / 2); p.setZ(i, p.getZ(i) * (1 - o * .45) + o * (sw || .2)); p.setY(i, p.getY(i) * (1 - o * .5) + (di < 0 ? (o < .32 ? -o * 3.2 : -1.02 + (o - .32) * 2.4) : o * di)); } g.computeVertexNormals(); B.at(g, col, s * w / 4, y, f); } };
    wing(W, L * .25, .26, type === 'ftr' || type === 'fbm' ? -.35 : -.4, L * .12, type === 'fbm' ? -1 : .7, a);
    wing(W * .36, L * .12, .14, .15, -L * .5, .05, a, .3); B.box(.16, 1.9, 1.5, 0, 1, -L * .5, a); B.box(.18, .9, .7, 0, 1.3, -L * .56, mk);
    const cl = type === 'tor' ? 4.2 : type === 'ftr' ? 1.9 : 3; B.at(new THREE.SphereGeometry(.62, 8, 6), glass, 0, r * .8, L * .06 - cl * .1).box(.9, .85, cl, 0, r * .86, L * .04 - cl * .2, glass);
    for (const s of [-1, 1]) { const y = type === 'fbm' ? .15 : .24; B.cyl(.95, .95, .08, s * W * .33, y, L * .09, foe ? mk : '#27455f', 14); if (!foe) B.cyl(.5, .5, .1, s * W * .33, y + .01, L * .09, mk, 5); B.cyl(.34, .34, .25, s * 1.7, -1.75, L * .16, '#15181a', 8, 0, Math.PI / 2); B.box(.14, 1.2, .2, s * 1.7, -1.1, L * .16, b); }
    if (type === 'rec') { for (const s of [-1, 1]) { B.at(new THREE.SphereGeometry(.55, 8, 6).scale(1, 1, 5.4), b, s * 1.75, -1.9, L * .12); } }
    const g = new THREE.Group(), m = new THREE.Mesh(B.geo(), matV); m.castShadow = true; g.add(m);
    const pb = new Build(); pb.box(4, .3, .08, 0, 0, 0, '#1c1f21'); pb.box(.3, 4, .08, 0, 0, 0, '#1c1f21'); const pp = new THREE.Mesh(pb.geo(), matV); pp.position.z = -L * .42 - .25; pp.name = 'prop'; g.add(pp);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(2, 18), new THREE.MeshBasicMaterial({ color: 0xcfd8dc, transparent: true, opacity: .22, side: THREE.DoubleSide, depthWrite: false })); disc.position.z = pp.position.z; disc.name = 'disc'; g.add(disc);
    if (type === 'tor' || type === 'div' || type === 'fbm') { const o = new Build(); if (type === 'tor') o.cyl(.36, .36, 6, 0, -1.25, .6, '#3a3f42', 8, Math.PI / 2); else o.cyl(.4, .1, 2.2, 0, -1.3, .8, '#454a3c', 8, Math.PI / 2); const om = new THREE.Mesh(o.geo(), matV); om.name = 'ord'; g.add(om); }
    cache[key] = g;
  }
  return cache[key].clone();
}

/* ---------- target beacons ---------- */
const beams = [];
function beam() {
  const g = new THREE.Group(), m = { transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false };
  const c = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 620, 12, 1, true), new THREE.ShaderMaterial({ ...m, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 v; void main(){ gl_FragColor=vec4(1.,.82,.25,.62*pow(1.-v.y,1.4)); }' })); c.position.y = 310;
  const r = new THREE.Mesh(new THREE.RingGeometry(78, 92, 48), new THREE.MeshBasicMaterial({ ...m, color: 0xffd23f, opacity: .9 })); r.rotation.x = -Math.PI / 2; r.position.y = 3; g.add(c, r); scene.add(g); return g;
}

/* ---------- pickup coins ---------- */
let icons = null; const coins = {};
function drawCoin(x, r, k) { // centred on 0,0; the chart uses the same drawing
  const disc = (q, c) => { x.fillStyle = c; x.beginPath(); x.arc(0, 0, q, 0, 7); x.fill(); };
  disc(r, '#0f5a3a'); disc(r * .94, '#46c682'); disc(r * .82, '#187a4e'); x.fillStyle = '#fff';
  const a = icons && icons.air[k], s = icons && icons.ship[k];
  if (a) { const z = r * 1.22 / 24; x.save(); x.scale(z, z); x.translate(-12, -11.5); x.fill(a); x.restore(); }
  else if (s) { const z = r * 1.4 / 52; x.save(); x.scale(z, z * 1.25); x.translate(-26, -12); x.fill(s); x.restore(); }
  else if (k === 'sup') { const w = r * .26, l = r * .56; x.fillRect(-w / 2, -l, w, l * 2); x.fillRect(-l, -w / 2, l * 2, w); }
  else { x.font = `700 ${r * 1.2}px "Saira Condensed","Arial Narrow",sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', 0, r * .07); x.textBaseline = 'alphabetic'; }
}
function coin(k) {
  if (!coins[k]) { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.translate(128, 128); drawCoin(x, 127, k); const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
    const g = new THREE.Group(), rim = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 8, 48, 1, true), new THREE.MeshPhongMaterial({ color: 0x2f9a66, shininess: 60, fog: false })); rim.rotation.x = Math.PI / 2; g.add(rim);
    for (const s of [1, -1]) { const f = new THREE.Mesh(new THREE.CircleGeometry(40, 48), new THREE.MeshBasicMaterial({ map: t, fog: false })); f.position.z = 4 * s; if (s < 0) f.rotation.y = Math.PI; g.add(f); } coins[k] = g; }
  return coins[k].clone();
}

/* ---------- textures made from noise ---------- */
function makeTextures() {
  const N = 256, H = new Float32Array(N * N), r = Sim.rng(7), wv = [];
  for (let i = 0; i < 46; i++) { const k = 2 + r() * 22, a = (r() - .5) * 2.4 + .6; wv.push([Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), r() * 6.28, 1 / (k + 1)]); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let h = 0; for (const w of wv) { const s = Math.sin((x * w[0] + y * w[1]) / N * 6.2832 + w[2]); h += (1 - Math.abs(s)) * w[3]; } H[y * N + x] = h; }
  let mn = 1e9, mx = -1e9; for (const h of H) { mn = Math.min(mn, h); mx = Math.max(mx, h); }
  const D = new Uint8Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const q = (a, b) => H[((b + N) % N) * N + (a + N) % N], i = (y * N + x) * 4; D[i] = clamp(128 + (q(x + 1, y) - q(x - 1, y)) * 420, 0, 255); D[i + 1] = clamp(128 + (q(x, y + 1) - q(x, y - 1)) * 420, 0, 255); D[i + 2] = 255; D[i + 3] = (H[y * N + x] - mn) / (mx - mn) * 255; }
  nTex = new THREE.DataTexture(D, N, N, THREE.RGBAFormat); nTex.wrapS = nTex.wrapT = THREE.RepeatWrapping; nTex.magFilter = THREE.LinearFilter; nTex.minFilter = THREE.LinearMipmapLinearFilter; nTex.generateMipmaps = true; nTex.anisotropy = 4; nTex.needsUpdate = true;
  const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return new THREE.CanvasTexture(c); };
  puffTex = cv(64, 64, x => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,255,255,.62)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  foamTex = cv(128, 512, (x, w, h) => { for (let i = 0; i < 2600; i++) { const a = Math.random() * 6.283, u = Math.pow(Math.random(), .5), e = .78 + (Math.random() - .5) * .36, px = w / 2 + Math.cos(a) * w * .5 * e * .82, py = h / 2 + Math.sin(a) * h * .5 * e * .97; x.fillStyle = `rgba(255,255,255,${.05 + Math.random() * .22})`; x.beginPath(); x.arc(px, py, 1 + Math.random() * 4 * u, 0, 7); x.fill(); } });
  trackTex = cv(16, 256, (x, w, h) => { for (let i = 0; i < 700; i++) { const y = Math.random() * h; x.fillStyle = `rgba(255,255,255,${(1 - y / h) * .5})`; x.fillRect(w / 2 + (Math.random() - .5) * (4 + 11 * y / h), y, 2, 3); } });
}
function cloudTex(dark) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
  for (let p = 0; p < 2; p++) for (let i = 0; i < 46; i++) { const t = Math.random(), px = 34 + t * 188, e = Math.sin(t * Math.PI), py = 96 - Math.random() * 58 * e + (p ? -5 : 4), r = 9 + Math.random() * 20 * (.4 + e), g = x.createRadialGradient(px, py, 0, px, py, r), q = dark ? (p ? '112,122,130' : '76,86,96') : (p ? '255,248,232' : '196,200,206'); g.addColorStop(0, `rgba(${q},.55)`); g.addColorStop(1, `rgba(${q},0)`); x.fillStyle = g; x.fillRect(0, 0, 256, 128); }
  return new THREE.CanvasTexture(c);
}

/* ---------- sea and sky ---------- */
const GL = `
uniform vec3 hor,zen,deep,sunC,sunD; uniform float T,fogD; uniform sampler2D nz;
vec3 skyc(vec3 d){ float h=max(d.y,0.); vec3 c=mix(hor,zen,pow(h,.52)); float s=max(dot(d,sunD),0.); return c+sunC*(pow(s,8.)*.16+pow(s,64.)*.3); }
float fogF(float d){ float f=d*fogD; return 1.-exp(-f*f); }`;
const U = {};
function makeSea() {
  Object.assign(U, { hor: { value: lin(C.hor) }, zen: { value: lin(C.zen) }, deep: { value: lin(C.deep) }, sunC: { value: lin(C.sun) }, sunD: { value: SUN }, T: { value: 0 }, fogD: { value: fog }, nz: { value: nTex }, cam: { value: new THREE.Vector3() } });
  const A = 120, K = 76, pos = [], ix = []; pos.push(0, 0, 0);
  for (let i = 0; i < K; i++) { const r = 8 * Math.pow(1.11, i) + i * 5; for (let a = 0; a < A; a++) pos.push(Math.cos(a / A * 6.28319) * r, 0, Math.sin(a / A * 6.28319) * r); }
  for (let a = 0; a < A; a++) ix.push(0, 1 + (a + 1) % A, 1 + a);
  for (let i = 0; i < K - 1; i++) for (let a = 0; a < A; a++) { const p = 1 + i * A + a, q = 1 + i * A + (a + 1) % A; ix.push(p, q, p + A, q, q + A, p + A); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(ix);
  ocean = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: U, vertexShader: `
    uniform vec3 cam; uniform float T; varying vec3 W; varying float H;
    void main(){ vec3 p=position; p.xz+=cam.xz; float d=length(position.xz), k=exp(-d/1400.);
    float h=sin(p.x*.031+p.z*.019+T*.8)*.55+sin(p.x*-.017+p.z*.044+T*.95)*.45+sin(p.x*.083-p.z*.05+T*1.5)*.22; p.y=h*k-d*d*2.2e-7; W=p; H=h*k; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
  fragmentShader: `precision highp float; varying vec3 W; varying float H; uniform vec3 cam;` + GL + `
    void main(){ vec3 v=cam-W; float d=length(v); v/=d;
    vec4 a=texture2D(nz,W.xz/61.+T*vec2(.013,.02)), b=texture2D(nz,W.zx/173.-T*vec2(.006,.009)), c=texture2D(nz,W.xz/690.+T*vec2(.002,-.003));
    float n1=exp(-d/420.), n2=exp(-d/1700.), n3=exp(-d/7000.);
    vec2 s=(a.xy-.502)*n1*.62+(b.xy-.502)*n2*.66+(c.xy-.502)*(.16+n3*.5);
    vec3 n=normalize(vec3(s.x,1.,s.y)); float f=.025+.975*pow(1.-max(dot(n,v),0.),5.); f=min(f,.82);
    vec3 r=reflect(-v,n); r.y=abs(r.y)+.02; r=normalize(r);
    vec3 up=deep+vec3(.0,.10,.10)*(a.w*.35*n1+b.w*.45*n2+.12)+vec3(.02,.05,.045)*H;
    vec3 col=mix(up,skyc(r),f); float sp=max(dot(r,sunD),0.); col+=sunC*(pow(sp,420.)*1.3+pow(sp,46.)*.2);
    float cap=smoothstep(.79,.95,a.w*.5+b.w*.34+c.w*.3-.1+H*.05); col=mix(col,vec3(.93,.95,.93),cap*n2*.62);
    vec3 fd=normalize(vec3(-v.x,0.02,-v.z)); col=mix(col,skyc(fd),fogF(d)); gl_FragColor=vec4(col,1.); }` }));
  ocean.frustumCulled = false; scene.add(ocean);
  sky = new THREE.Mesh(new THREE.SphereGeometry(19000, 32, 20), new THREE.ShaderMaterial({ uniforms: U, side: THREE.BackSide, depthWrite: false, vertexShader: `varying vec3 D; void main(){ D=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `precision highp float; varying vec3 D;` + GL + `
    void main(){ vec3 d=normalize(D); vec3 c=skyc(d); float y=max(d.y,0.); vec2 p=d.xz/(y+.16);
    float m=texture2D(nz,p*.11+T*.0004).w*.6+texture2D(nz,p.yx*.27).w*.4; float q=smoothstep(.5,.78,m)*smoothstep(.02,.3,y)*.5; c=mix(c,vec3(1.,.96,.89),q);
    float s=dot(d,sunD); c+=sunC*smoothstep(.9991,.9996,s)*2.; gl_FragColor=vec4(c,1.); }` }));
  sky.renderOrder = -2; sky.frustumCulled = false; scene.add(sky);
}

/* ---------- effects ---------- */
const NP = 1500, NT = 220; let pp, pi = 0, tp, ti = 0; const PD = [], TD = [];
function makeFx() {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NP * 3), 3)); g.setAttribute('c', new THREE.BufferAttribute(new Float32Array(NP * 4), 4)); g.setAttribute('z', new THREE.BufferAttribute(new Float32Array(NP), 1));
  pp = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { m: { value: puffTex }, k: { value: 1 } }, transparent: true, depthWrite: false, vertexShader: `attribute vec4 c; attribute float z; varying vec4 v; uniform float k; void main(){ v=c; vec4 p=modelViewMatrix*vec4(position,1.); gl_PointSize=min(z*k/max(-p.z,1.),900.); gl_Position=projectionMatrix*p; }`, fragmentShader: `varying vec4 v; uniform sampler2D m; void main(){ float a=texture2D(m,gl_PointCoord).a*v.a; if(a<.01)discard; gl_FragColor=vec4(v.rgb,a); }` }));
  pp.frustumCulled = false; scene.add(pp); for (let i = 0; i < NP; i++) PD.push({ l: 0 });
  const t = new THREE.BufferGeometry(); t.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NT * 6), 3)); t.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NT * 6), 3));
  tp = new THREE.LineSegments(t, new THREE.LineBasicMaterial({ vertexColors: true })); tp.frustumCulled = false; scene.add(tp); for (let i = 0; i < NT; i++) TD.push({ l: 0 });
}
function puff(x, y, z, o) { const p = PD[pi = (pi + 1) % NP]; p.x = x; p.y = y; p.z = z; p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0; p.g = o.g || 0; p.l = p.L = o.l || 2; p.a = o.a || .7; p.s = o.s || 10; p.gr = o.gr || 0; p.c = o.c || WHITE; p.c2 = o.c2 || p.c; p.dr = o.dr || 0; }
const WHITE = [.95, .97, .96], SMK = [.13, .13, .14], GREY = [.45, .45, .46], FIRE = [1, .72, .25], EMB = [.85, .28, .08], rn = a => (Math.random() - .5) * a;
function trace(a, b, life, col, arc) { const t = TD[ti = (ti + 1) % NT]; t.a = a; t.b = b; t.l = t.L = life; t.c = col; t.k = arc || 0; }
function boom(x, y, z, k) {
  for (let i = 0; i < 9 * k; i++) puff(x + rn(8 * k), y + rn(6 * k), z + rn(8 * k), { vx: rn(26 * k), vy: 6 + Math.random() * 20 * k, vz: rn(26 * k), g: 9, l: .5 + Math.random() * .8, s: 14 * k, gr: 12 * k, a: .95, c: FIRE, c2: EMB });
  for (let i = 0; i < 7 * k; i++) puff(x + rn(10 * k), y + 4, z + rn(10 * k), { vx: rn(10), vy: 8 + Math.random() * 14, vz: rn(10), dr: .5, l: 3 + Math.random() * 3, s: 16 * k, gr: 14, a: .7, c: SMK, c2: GREY });
}
function splash(x, z, k) { for (let i = 0; i < 12 * k; i++) puff(x + rn(7 * k), 1, z + rn(7 * k), { vx: rn(7 * k), vy: 14 * k + Math.random() * 26 * k, vz: rn(7 * k), g: 24, l: 1.5 + Math.random() * 1.1, s: 8 * k, gr: 5 * k, a: .8 }); }
function stepFx(dt) {
  const g = pp.geometry, P = g.attributes.position.array, Cc = g.attributes.c.array, Z = g.attributes.z.array;
  for (let i = 0; i < NP; i++) { const p = PD[i]; if (p.l <= 0) { Z[i] = 0; Cc[i * 4 + 3] = 0; continue; } p.l -= dt; p.vy -= p.g * dt; if (p.dr) { const q = 1 - p.dr * dt; p.vx = p.vx * q + 3.2 * dt; p.vz *= q; p.vy *= q; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.s += p.gr * dt;
    const u = clamp(p.l / p.L, 0, 1); P[i * 3] = p.x; P[i * 3 + 1] = Math.max(.5, p.y); P[i * 3 + 2] = p.z; for (let j = 0; j < 3; j++) Cc[i * 4 + j] = p.c2[j] + (p.c[j] - p.c2[j]) * u; Cc[i * 4 + 3] = p.a * Math.min(1, u * 2.2); Z[i] = p.s; }
  for (const k in g.attributes) g.attributes[k].needsUpdate = true;
  const Q = tp.geometry.attributes.position.array, K = tp.geometry.attributes.color.array;
  for (let i = 0; i < NT; i++) { const t = TD[i]; if (t.l <= 0) { for (let j = 0; j < 6; j++) Q[i * 6 + j] = 0; continue; } t.l -= dt; const u = 1 - clamp(t.l / t.L, 0, 1), w = Math.min(1, u + (t.k ? .025 : .12)); for (const [o, e] of [[0, u], [3, w]]) { for (let j = 0; j < 3; j++) Q[i * 6 + o + j] = t.a[j] + (t.b[j] - t.a[j]) * e; Q[i * 6 + o + 1] += t.k * 4 * e * (1 - e); for (let j = 0; j < 3; j++) K[i * 6 + o + j] = t.c[j]; } }
  tp.geometry.attributes.position.needsUpdate = tp.geometry.attributes.color.needsUpdate = true;
}

/* ---------- wakes ---------- */
const NW = 46; let wakeMat;
function makeWake() {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NW * 6), 3)); g.setAttribute('a', new THREE.BufferAttribute(new Float32Array(NW * 4), 2));
  const ix = []; for (let i = 0; i < NW - 1; i++) { const p = i * 2; ix.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); } g.setIndex(ix);
  if (!wakeMat) wakeMat = new THREE.ShaderMaterial({ uniforms: U, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `attribute vec2 a; varying vec2 v; varying vec3 W; void main(){ v=a; W=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: `precision highp float; varying vec2 v; varying vec3 W; uniform vec3 cam;` + GL + `void main(){ float e=abs(v.x); float n=texture2D(nz,W.xz/34.).w*.55+texture2D(nz,W.zx/90.).w*.45; float edge=smoothstep(.55,.9,e)*(1.-smoothstep(.93,1.,e)); float m=(1.-smoothstep(.2,.75,e))*.75+edge*.8; float k=m*v.y*smoothstep(.32,.68,n+v.y*.25); k*=1.-fogF(distance(cam,W)); gl_FragColor=vec4(.9,.95,.94,k*.85); }` });
  const m = new THREE.Mesh(g, wakeMat); m.frustumCulled = false; m.renderOrder = 1; scene.add(m); return { m, p: [] };
}
function stepWake(w, x, z, h, beam, v) {
  const L = w.p[0]; if (!L || Math.hypot(L.x - x, L.z - z) > 15) { w.p.unshift({ x, z, h, v }); if (w.p.length > NW - 1) w.p.pop(); }
  const P = w.m.geometry.attributes.position.array, A = w.m.geometry.attributes.a.array, pts = [{ x, z, h, v }, ...w.p];
  for (let i = 0; i < NW; i++) { const q = pts[Math.min(i, pts.length - 1)], u = i / NW, k = beam * (.42 + u * 1.9), c = Math.cos(q.h) * k, s = Math.sin(q.h) * k, al = i < pts.length ? Math.pow(1 - u, 1.3) * clamp(q.v / 22, 0, 1) : 0; P.set([q.x - c, 1.5, q.z - s, q.x + c, 1.5, q.z + s], i * 6); A.set([-1, al, 1, al], i * 4); }
  w.m.geometry.attributes.position.needsUpdate = w.m.geometry.attributes.a.needsUpdate = true;
}

/* ---------- setting ---------- */
function init(canvas) {
  R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
  scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(lin(C.hor), fog); cam = new THREE.PerspectiveCamera(58, 1, 1, 21000);
  makeTextures(); makeSea(); makeFx();
  scene.add(new THREE.HemisphereLight(0xdbe8ef, 0x70807a, .84)); sunL = new THREE.DirectionalLight(0xffe6bd, .95); sunL.castShadow = true; sunL.shadow.mapSize.set(1536, 1536); const c = sunL.shadow.camera; c.left = c.bottom = -150; c.right = c.top = 150; c.near = 50; c.far = 700; sunL.shadow.bias = -.0012; sunL.shadow.normalBias = .4; scene.add(sunL, sunL.target);
  clouds = new THREE.Group(); const ms = [0, 1, 2].map(() => new THREE.SpriteMaterial({ map: cloudTex(0), transparent: true, depthWrite: false, opacity: .9 })), r = Sim.rng(3);
  for (let i = 0; i < 70; i++) { const s = new THREE.Sprite(ms[i % 3]), w = 1100 + r() * 1900; s.scale.set(w, w * .42, 1); s.position.set((r() - .5) * 30000, 950 + r() * 900, (r() - .5) * 30000); clouds.add(s); } scene.add(clouds);
  size();
}
function size() { const w = View.w, h = View.h; R.setPixelRatio(Math.min(devicePixelRatio || 1, quality > .9 ? 1.8 : quality > .6 ? 1.25 : 1)); R.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 66 : 52; cam.setViewOffset(w, h, 0, h * (w < h ? .13 : .06), w, h); cam.updateProjectionMatrix(); pp.material.uniforms.k.value = R.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360)); }

function island(i) {
  const g = new THREE.PlaneGeometry(2, 2, 44, 44); g.rotateX(-Math.PI / 2); const p = g.attributes.position, r = Sim.rng(i.s), ph = [r() * 6, r() * 6, r() * 6, r() * 6], col = [], pk = [.15 + r() * .2, r() * 6.28];
  const H = (x, z) => { const a = Math.atan2(z, x), d = Math.hypot(x, z) / (.86 + .1 * Math.sin(a * 3 + ph[0]) + .06 * Math.sin(a * 5 + ph[1])), px = x - Math.cos(pk[1]) * pk[0], pz = z - Math.sin(pk[1]) * pk[0], q = Math.hypot(px, pz), rg = 1 - Math.abs(Math.sin(a * 4 + q * 5 + ph[2])) * .35; return d > 1 ? -12 : Math.pow(1 - d, .7) * 26 + Math.pow(Math.max(0, 1 - q * 1.25), 2.1) * i.r * .62 * rg + Math.sin(x * 19 + ph[3]) * Math.sin(z * 17) * 7 * (1 - d); };
  for (let k = 0; k < p.count; k++) { const x = p.getX(k), z = p.getZ(k), h = H(x, z); p.setXYZ(k, x * i.r * 1.02, h, z * i.r * 1.02); const c = lin(h < 7 ? '#dcc690' : h < 60 ? '#56773c' : h < 220 ? '#3f6236' : '#6d6a52'); c.multiplyScalar(.9 + Math.random() * .2); col.push(c.r, c.g, c.b); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); const G = new THREE.Group(); G.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })));
  const tr = new Build(); tr.cyl(.5, .8, 12, 0, 6, 0, '#7b6446', 5); for (let k = 0; k < 6; k++) tr.at(new THREE.ConeGeometry(1.6, 10, 4), k % 2 ? '#3f6b32' : '#4f7d3a', Math.cos(k * 1.047) * 4, 11.4, Math.sin(k * 1.047) * 4, Math.sin(k * 1.047) * -1.75, 0, -Math.cos(k * 1.047) * 1.75);
  const n = 130, im = new THREE.InstancedMesh(tr.geo(), matV, n), m = new THREE.Matrix4(); let c = 0; for (let k = 0; k < 2000 && c < n; k++) { const x = r() * 2 - 1, z = r() * 2 - 1, h = H(x, z); if (h > 5 && h < 50) { const s = .8 + r() * .9; m.makeRotationY(r() * 6).scale(new THREE.Vector3(s, s, s)).setPosition(x * i.r * 1.02, h - 1, z * i.r * 1.02); im.setMatrixAt(c++, m); } } im.count = c; im.frustumCulled = false; G.add(im);
  const sf = new THREE.Mesh(new THREE.RingGeometry(i.r * .78, i.r * 1.1, 80, 1), new THREE.MeshBasicMaterial({ color: 0x9fdccb, transparent: true, opacity: .34, depthWrite: false })); sf.rotation.x = -Math.PI / 2; sf.position.y = 1.6; G.add(sf); G.position.set(i.x, 0, i.z); return G;
}
function reset(seed, wx) {
  T = 0; rate = {};
  for (const [m, f] of [[ships, s => { scene.remove(s.g, s.w.m, s.fo); }], [planes, p => scene.remove(p.g)], [tors, t => scene.remove(t.g)], [picks, p => scene.remove(p.g)]]) { m.forEach(f); m.clear(); } squads.clear();
  if (islG) scene.remove(islG); islG = new THREE.Group(); for (const i of Sim.islands(seed)) islG.add(island(i)); scene.add(islG);
  wxG.forEach(w => scene.remove(w)); wxG = []; const dt2 = [cloudTex(1), cloudTex(1)], r = Sim.rng(11);
  for (const w of wx) { const g = new THREE.Group(); for (let i = 0; i < 18; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dt2[i % 2], transparent: true, depthWrite: false, opacity: .92 })), a = r() * 6.28, d = Math.sqrt(r()) * w[2] * .9; s.scale.set(w[2] * 1.1, w[2] * .5, 1); s.position.set(Math.cos(a) * d, 560 + r() * 330, Math.sin(a) * d); g.add(s); }
    const rain = new THREE.Mesh(new THREE.CylinderGeometry(w[2] * .9, w[2] * .8, 620, 32, 1, true), new THREE.ShaderMaterial({ uniforms: { T: U.T, nz: U.nz }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `varying vec2 v; varying float e; void main(){ v=uv; vec4 q=modelViewMatrix*vec4(position,1.); e=abs(dot(normalize(normalMatrix*normal),normalize(q.xyz))); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`, fragmentShader: `varying vec2 v; varying float e; uniform sampler2D nz; uniform float T; void main(){ float n=texture2D(nz,vec2(v.x*9.+v.y*.25,v.y*.25+T*.22)).w; gl_FragColor=vec4(.45,.51,.56,(.22+n*.5)*smoothstep(0.,.1,v.y)*(1.-smoothstep(.55,1.,v.y))*smoothstep(0.,.75,e)*.85); }` })); rain.position.y = 300; g.add(rain); scene.add(g); wxG.push(g); }
  PD.forEach(p => p.l = 0); TD.forEach(t => t.l = 0); seenEv = 0; view = null; camS.mode = 'orbit'; camS.yaw = View.w < View.h ? .2 : .42; camS.pitch = View.w < View.h ? .36 : .3; camS.dist = View.w < View.h ? 380 : 290; camS.aim = null;
}

/* ---------- per-frame ---------- */
const dk = (c, s, y, f) => { const a = Math.sin(c.h), b = Math.cos(c.h); return [c.x + a * f + b * s, y + c.hy, c.z - b * f + a * s]; };
const evts = []; let onEv = () => {};
function feed(v, now) { view = v; viewAt = now; for (const e of v.ev) if (e[0] > seenEv) { seenEv = e[0]; evts.push(e); } }
function chase(o, x, z, h, dt, k) { if (o.x === undefined || Math.hypot(o.x - x, o.z - z) > 900) { o.x = x; o.z = z; o.h = h; } const a = 1 - Math.exp(-k * dt); o.x += (x - o.x) * a; o.z += (z - o.z) * a; o.h = wrap(o.h + wrap(h - o.h) * a); }
const every = (k, s) => { if ((rate[k] || 0) > T) return false; rate[k] = T + s * (.7 + Math.random() * .6); return true; };

function updShips(dt, age) {
  const live = new Set(); let me = null;
  for (const s of view.ships) {
    live.add(s.id); let o = ships.get(s.id);
    if (!o) { const g = shipModel(s.type, !s.mine), d = SHIP[s.type]; const fo = new THREE.Mesh(new THREE.PlaneGeometry(d.beam * 1.75, d.len * 1.1), new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false })); fo.rotation.order = 'YXZ'; fo.rotation.x = -Math.PI / 2; scene.add(g, fo); o = { g, fo, w: makeWake(), hy: 0, ph: Math.random() * 6, type: s.type, mine: s.mine }; g.rotation.order = 'YXZ'; ships.set(s.id, o); }
    chase(o, s.x + Math.sin(s.h) * s.v * age, s.z - Math.cos(s.h) * s.v * age, s.h, dt, 5); const d = SHIP[s.type], k = s.type === 'dd' ? 2 : s.type === 'cv' ? .5 : .9;
    o.v = s.v; o.dead = s.dead; o.hp = s.hp; const dd = s.dead ? s.dead + age : 0, sink = dd ? Math.max(0, dd - 4) : 0;
    o.hy = Math.sin(T * .55 + o.ph) * .35 * k - Math.pow(sink, 1.55) * .28; o.g.position.set(o.x, o.hy, o.z); o.roll = (o.roll || 0) + ((Math.sin(T * .42 + o.ph) * .006 * k + clamp(wrap(s.h - (o.ph2 || s.h)) * 6, -.05, .05)) - (o.roll || 0)) * dt; o.ph2 = s.h;
    o.g.rotation.set(Math.sin(T * .5 + o.ph) * .0035 * k + Math.min(.5, sink * .016), -o.h, o.roll + Math.min(.55, dd * .022) * (s.id % 2 ? 1 : -1));
    o.g.visible = dd < 40; o.fo.visible = o.g.visible && !sink; o.fo.position.set(o.x, 1.35, o.z); o.fo.rotation.y = -o.h; o.fo.material.opacity = clamp(s.v / 26, .15, .95);
    stepWake(o.w, o.x - Math.sin(o.h) * d.len * .42, o.z + Math.cos(o.h) * d.len * .42, o.h, d.beam, dd > 6 ? 0 : s.v);
    const far = Math.hypot(o.x - cam.position.x, o.z - cam.position.z);
    if (far < 5200 && !sink) { // funnel smoke, bow spray, fires
      const f = { cv: [14.6, 40, 3], dd: [0, 18, 5], ca: [0, 25, 0], bb: [0, 31, -3], ar: [0, 26, -14] }[s.type];
      if (every('s' + s.id, .16)) { const q = dk(o, f[0], f[1], f[2]); puff(q[0], q[1], q[2], { vx: 3, vy: 5, vz: rn(2), dr: .3, l: 4.5, s: 6, gr: 7, a: .2, c: SMK, c2: GREY }); }
      if (far < 1800 && s.v > 8 && every('b' + s.id, .09)) for (const e of [-1, 1]) { const q = dk(o, e * d.beam * .16, 2, d.len * .47); puff(q[0], q[1], q[2], { vx: Math.cos(o.h) * e * 9, vz: Math.sin(o.h) * e * 9, vy: 5 + Math.random() * 4, g: 12, l: 1, s: 5, gr: 7, a: .5 }); }
    }
    const fr = s.hp / d.hp;
    if ((s.fire > 0 || fr < .5 || dd) && o.g.visible && every('f' + s.id, .07)) for (let n = dd ? 3 : fr < .25 ? 2 : 1; n--;) { const a = s.type === 'cv' && s.fire > 0 && !dd ? .28 : .3, q = dk(o, rn(d.beam * .6), d.type === 'cv' ? DECK : 12 + (s.type === 'cv' ? 7 : 0), rn(d.len * a * 2)); if (q[1] < 0) q[1] = 1; puff(...q, { vx: 2, vy: 9, vz: rn(3), dr: .25, l: 6, s: 10, gr: 11, a: .72, c: SMK, c2: GREY }); if (s.fire > 0 || dd) puff(...q, { vy: 9, l: .8, s: 11, gr: -4, a: .9, c: FIRE, c2: EMB }); }
    if (dd && dd < 9 && every('x' + s.id, .8)) { boom(...dk(o, rn(20), 14, rn(d.len * .7)), 2); onEv('boom', far); }
    if (s.id === view.cv) me = o;
  }
  ships.forEach((o, id) => { if (!live.has(id)) { scene.remove(o.g, o.w.m, o.fo); o.w.m.geometry.dispose(); ships.delete(id); } });
  return me;
}

const SPOT = (k, bow) => { const r = Math.floor(k / 3), c = k % 3; return bow ? [(c - 1) * 9.6, 104 - r * 12 - (c === 1 ? -4 : 0)] : [(c - 1) * 10.4, -112 + r * 12.5 + (c === 1 ? 5 : 0)]; };
const ELEV = [-8.5, 20];
function getPlane(key, q) { let p = planes.get(key); if (!p) { const g = planeModel(q.type, !q.mine); g.rotation.order = 'YXZ'; scene.add(g); p = { g, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, h: 0, pi: 0, ro: 0, m: '', prop: g.getObjectByName('prop'), disc: g.getObjectByName('disc'), ord: g.getObjectByName('ord'), i: Math.random() * 9 }; planes.set(key, p); } return p; }
function deckMove(p, c, s, f, dt, sp) { // taxi in deck coordinates
  const ds = s - p.s, df = f - p.f, d = Math.hypot(ds, df), m = Math.min(d, sp * dt); if (d > .05) { p.s += ds / d * m; p.f += df / d * m; } p.dh = (p.dh || 0) + ((d > 1.5 ? clamp(Math.atan2(ds, Math.abs(df) + 2), -.9, .9) : 0) - (p.dh || 0)) * Math.min(1, dt * 3);
  if (p.up < 0) p.up = Math.min(0, p.up + 4.5 * dt); return d;
}
function setDeck(p, c, pitch) { const q = dk(c, p.s, DECK + 2.05 + (p.up || 0), p.f); p.x = q[0]; p.y = q[1]; p.z = q[2]; p.h = c.h + (p.dh || 0); p.pi = pitch || 0; p.ro = 0; }
function flyTo(p, t, sp, dt) {
  let dx = t[3] + (t[0] - p.x) * .85, dy = (t[4] || 0) + (t[1] - p.y) * .9, dz = t[5] + (t[2] - p.z) * .85; const l = Math.hypot(dx, dz), hi = sp * 1.75, lo = sp * .6; const k = l > hi ? hi / l : l < lo && l > .1 ? lo / l : 1; dx *= k; dz *= k; dy = clamp(dy, -95, 60);
  const a = Math.min(1, dt * 1.7), oh = Math.atan2(p.vx, -p.vz); p.vx += (dx - p.vx) * a; p.vy += (dy - p.vy) * a; p.vz += (dz - p.vz) * a; p.x += p.vx * dt; p.y = Math.max(7, p.y + p.vy * dt); p.z += p.vz * dt;
  const nh = Math.atan2(p.vx, -p.vz), w = wrap(nh - oh) / Math.max(dt, .001); p.h = nh; p.pi += (Math.atan2(p.vy, Math.hypot(p.vx, p.vz)) - p.pi) * Math.min(1, dt * 5); p.ro += (clamp(w * 1.5, -1.25, 1.25) - p.ro) * Math.min(1, dt * 3.2);
}
function updPlanes(dt, age) {
  const use = new Set(), cvs = {}; ships.forEach(o => { if (o.type === 'cv') cvs[o.mine ? 1 : 0] = o; });
  const own = view.squads.filter(q => q.mine), mc = cvs[1], near = q => q.st === 'hold' || (q.st === 'ret' && mc && Math.hypot(q.x - mc.x, q.z - mc.z) < 4200);
  const bow = own.some(q => q.st === 'land') || (own.some(near) && !own.some(q => q.st === 'launch' || q.st === 'queue')); // clear the landing area
  let park = 0;
  for (const q of view.squads) {
    const c = cvs[q.mine ? 1 : 0], t = q.t + age, d = AIR[q.type], air = ['out', 'atk', 'ret', 'hold'].includes(q.st) || (q.st === 'launch' && t > LAUNCH_LEAD + ROLL);
    let L = squads.get(q.id); if (!L) squads.set(q.id, L = {});
    if (air) { const sp = q.st === 'launch' ? 85 : q.st === 'hold' ? 120 : d.spd; if (!L.air) { L.x = undefined; L.y = q.y; } chase(L, q.x + Math.sin(q.h) * sp * age, q.z - Math.cos(q.h) * sp * age, q.h, dt, 4); L.y += (q.y - L.y) * Math.min(1, dt * 3); L.sp = sp; L.r = 0; }
    L.air = air; L.q = q; if (q.st === 'rearm' || q.st === 'rebuild' || q.st === 'ready') L.n = q.n;
    let foe = null; if (air && q.st !== 'hold') for (const e of view.squads) if (e.mine !== q.mine && ['out', 'atk', 'ret'].includes(e.st) && Math.hypot(e.x - q.x, e.z - q.z) < 420 && (d.air || AIR[e.type].air)) { foe = e; break; }
    for (let i = 0; i < q.n; i++) {
      const key = q.id + ':' + i; let p = planes.get(key);
      if (q.st === 'rebuild' || (!c && !air)) continue;
      if (q.st === 'ready' || q.st === 'queue' || (q.st === 'launch' && t - LAUNCH_LEAD - i * LAUNCH_GAP < ROLL)) {
        const k = q.mine ? park++ : i, tl = q.st === 'launch' ? t - LAUNCH_LEAD - i * LAUNCH_GAP : -99; if (k > 11 && tl < -3) continue;
        p = getPlane(key, q); use.add(key); if (p.m !== 'deck') { p.m = 'deck'; const sp = SPOT(Math.min(k, 11), bow); if (T < 3 || !p.born) { p.s = sp[0]; p.f = sp[1]; p.up = T < 3 ? 0 : -9; if (T >= 3) { p.s = ELEV[0]; p.f = ELEV[1]; } } else { p.s = ELEV[0]; p.f = ELEV[1]; p.up = -9; } p.born = 1; p.dh = 0; }
        if (tl > 0) { p.s += (0 - p.s) * Math.min(1, dt * 4); p.f = -58 + .5 * 27.8 * tl * tl; p.up = 0; p.dh *= 1 - dt * 5; setDeck(p, c, .03); p.sp = 1; if (p.f > -50 && every('sw' + key, 4)) onEv('takeoff', Math.hypot(p.x - cam.position.x, p.z - cam.position.z)); }
        else { const sp = tl > -2 ? [0, -58] : SPOT(Math.min(k, 11), bow && tl < -50); deckMove(p, c, sp[0], sp[1], dt, tl > -2 ? 26 : bow ? 20 : 13); setDeck(p, c, .1); p.sp = q.st === 'launch' || q.st === 'queue' ? 1 : 0; }
        if (p.ord) p.ord.visible = true; continue;
      }
      if (q.st === 'rearm') { if (p && p.m === 'roll') { use.add(key); landed(p, c, dt); } continue; }
      if (q.st === 'land') {
        const tl = t - i * LAND_GAP; p = getPlane(key, q); use.add(key); p.sp = 1; if (p.ord) p.ord.visible = !!q.ammo;
        if (tl < 0) { if (p.m !== 'air') spawnAir(p, c.x - Math.sin(c.h) * 1000, 130, c.z + Math.cos(c.h) * 1000, c.h, 120); const a = T * .28 + i * .5, o = dk(c, -500 + Math.cos(a) * 420, 130, -700 + Math.sin(a) * 420); flyTo(p, [o[0], o[1], o[2], 0, 0, 0], 120, dt); continue; }
        if (tl < LAND_GLIDE) { if (p.m !== 'glide') { if (p.m !== 'air') spawnAir(p, c.x - Math.sin(c.h) * 700, 95, c.z + Math.cos(c.h) * 700, c.h, 100); p.m = 'glide'; p.gs = [p.x, p.y, p.z, p.vx, p.vz]; } const r = LAND_GLIDE - tl, o = dk(c, 0, DECK + 2.1 + r * 9 + r * r * .6, -70 - r * 92), w = sm(0, 3.4, tl), ox = p.x, oz = p.z, g = p.gs; p.x = (g[0] + g[3] * tl) * (1 - w) + o[0] * w; p.z = (g[2] + g[4] * tl) * (1 - w) + o[2] * w; p.y = g[1] * (1 - w) + o[1] * w; const nh = Math.hypot(p.x - ox, p.z - oz) > .05 ? Math.atan2(p.x - ox, -(p.z - oz)) : p.h; p.ro += (clamp(wrap(nh - p.h) * 20, -.7, .7) - p.ro) * Math.min(1, dt * 3); p.h = wrap(p.h + wrap(nh - p.h) * Math.min(1, dt * 6)); p.pi += (.09 - p.pi) * Math.min(1, dt * 2); continue; }
        if (p.m !== 'roll') { p.m = 'roll'; p.s = 0; p.f = -70; p.up = 0; p.dh = 0; p.rt = 0; for (let k = 0; k < 4; k++) { const o = dk(c, rn(4), DECK + .6, -70); puff(...o, { vy: 2, l: .8, s: 4, gr: 6, a: .4, c: GREY }); } onEv('trap', Math.hypot(p.x - cam.position.x, p.z - cam.position.z)); }
        landed(p, c, dt); continue;
      }
      // in the air
      const dmg = q.d && +q.d.replace(/0/g, '')[i]; if (dmg && dmg < 5 && p && every('dm' + key, .06)) puff(p.x, p.y, p.z, { vy: 2, l: 1.8, s: 5, gr: 6, a: .55, c: SMK, c2: GREY });
      p = getPlane(key, q); use.add(key); p.sp = 1; if (p.ord) p.ord.visible = !!q.ammo;
      if (p.m === 'deck') { const k = 100 + (c ? c.v : 0); p.m = 'air'; p.vx = Math.sin(p.h) * k; p.vz = -Math.cos(p.h) * k; p.vy = -4; p.to = 1.6; }
      const row = Math.ceil(i / 2), sd = i % 2 ? -1 : 1, s = sd * row * 21, f = -row * 17, a = Math.sin(L.h), b = Math.cos(L.h);
      let o = [L.x + a * f + b * s, L.y + row * 3.5 + Math.sin(T * .7 + i * 2) * 1.5, L.z - b * f + a * s, a * L.sp, 0, -b * L.sp];
      if (foe) { const w = T * 1.15 + i * 1.9 + q.id, rr = 90 + 50 * Math.sin(w * .6); o = [foe.x + Math.cos(w) * rr, Math.max(25, foe.y + Math.sin(w * 1.4) * 45), foe.z + Math.sin(w) * rr, -Math.sin(w) * rr, 0, Math.cos(w) * rr]; if (every('tr' + key, .35)) { const k = 260; trace([p.x, p.y, p.z], [p.x + Math.sin(p.h) * k, p.y + Math.sin(p.pi) * k, p.z - Math.cos(p.h) * k], .35, [1, .85, .45]); onEv('mg', Math.hypot(p.x - cam.position.x, p.z - cam.position.z)); } }
      if (p.m !== 'air') spawnAir(p, o[0], o[1], o[2], L.h, L.sp); if (Math.hypot(p.x - o[0], p.z - o[2]) > 1900) spawnAir(p, o[0], o[1], o[2], L.h, L.sp);
      if (p.to > 0) { p.to -= dt; p.x += p.vx * dt; p.z += p.vz * dt; p.y += (p.to > 1 ? -3 : 7) * dt; p.pi += (.13 - p.pi) * dt * 2; } else flyTo(p, o, L.sp, dt);
    }
  }
  planes.forEach((p, k) => {
    if (!use.has(k)) {
      const [id, i] = k.split(':'), q = view.squads.find(a => a.id == id);
      if (p.m === 'fall') { } else if (q && (p.m === 'air' || p.m === 'glide') && (+i >= q.n || q.st === 'rebuild')) { p.m = 'fall'; p.vy = p.vy || 0; boom(p.x, p.y, p.z, 1); onEv('flak', Math.hypot(p.x - cam.position.x, p.z - cam.position.z)); } else { scene.remove(p.g); planes.delete(k); return; }
      p.vy -= 32 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.ro += 3 * dt; p.pi = Math.atan2(p.vy, 120); if (every('fl' + k, .03)) puff(p.x, p.y, p.z, { vy: 3, l: 2.6, s: 7, gr: 7, a: .75, c: SMK, c2: GREY });
      if (p.y < 1) { splash(p.x, p.z, 1); scene.remove(p.g); planes.delete(k); return; }
    }
    const dd = Math.hypot(p.x - cam.position.x, p.y - cam.position.y, p.z - cam.position.z), s = p.m === 'deck' || p.m === 'roll' ? 1 : clamp(dd / 620, 1, 3.4); p.zs = (p.zs || 1) + (s - (p.zs || 1)) * Math.min(1, dt * 2); p.g.scale.setScalar(p.zs); p.g.position.set(p.x, p.y, p.z); p.g.rotation.set(p.pi, -p.h, -p.ro); p.prop.visible = !p.sp; p.disc.visible = !!p.sp; if (p.sp) p.disc.rotation.z += dt * 30;
  });
}
function spawnAir(p, x, y, z, h, sp) { p.m = 'air'; p.born = 1; p.x = x; p.y = y; p.z = z; p.h = h; p.vx = Math.sin(h) * sp; p.vz = -Math.cos(h) * sp; p.vy = 0; p.to = 0; }
function landed(p, c, dt) { p.rt += dt; const u = Math.min(p.rt, 1.55); if (p.rt < 1.7) { p.f = -70 + 92 * u - 29.5 * u * u; p.h = c.h; setDeck(p, c, .1 * sm(0, .5, p.rt)); } else if (p.up > -.01 && deckMove(p, c, ELEV[0], ELEV[1], dt, 15) > .4) { p.sp = p.rt < 3; setDeck(p, c, .1); } else { p.up = (p.up || 0) - 5 * dt; p.sp = 0; setDeck(p, c, .1); p.g.visible = p.up > -7; } if (p.up >= -.01) p.g.visible = true; }

function updMisc(dt, age) {
  const live = new Set(); for (const t of view.tors) { live.add(t.id); let o = tors.get(t.id); if (!o) { const g = new THREE.Group(), m = new THREE.Mesh(new THREE.PlaneGeometry(9, 230), new THREE.MeshBasicMaterial({ map: trackTex, transparent: true, depthWrite: false, opacity: .95 })); m.rotation.x = -Math.PI / 2; m.position.set(0, 1.9, 115); const b = new THREE.Mesh(new THREE.CylinderGeometry(.7, .7, 9, 8), new THREE.MeshPhongMaterial({ color: t.mine ? 0x3a4a52 : 0x7a2c22 })); b.rotation.x = Math.PI / 2; b.position.y = 1; g.add(m, b); scene.add(g); o = { g, t0: T }; tors.set(t.id, o); } chase(o, t.x + Math.sin(t.h) * 82 * age, t.z - Math.cos(t.h) * 82 * age, t.h, dt, 6); o.g.position.set(o.x, 0, o.z); o.g.rotation.y = -o.h; o.g.children[0].scale.y = clamp((T - o.t0) / 2.8, .05, 1); o.g.children[0].position.z = 115 * o.g.children[0].scale.y; }
  tors.forEach((o, k) => { if (!live.has(k)) { scene.remove(o.g); tors.delete(k); } });
  // a column of light and a ring on the water where your units are headed
  const goals = []; for (const u of [...view.squads, ...view.ships]) { if (!u.mine || !u.to && !u.tid || ['ret', 'hold', 'land', 'rearm', 'gone'].includes(u.st)) continue; const e = u.tid && ships.get(u.tid), g = e ? [e.x, e.z] : u.to; if (g && !goals.some(o => Math.hypot(o[0] - g[0], o[1] - g[1]) < 350)) goals.push(g); }
  while (beams.length < goals.length) beams.push(beam());
  beams.forEach((b, i) => { const g = goals[i]; b.visible = !!g; if (!g) return; const d = Math.hypot(g[0] - cam.position.x, g[1] - cam.position.z), k = clamp(d / 1400, 1, 6); b.position.set(g[0], 0, g[1]); b.children[0].scale.set(k, 1, k); const q = k * (1 + .12 * Math.sin(T * 3)); b.children[1].scale.set(q, q, q); });
  const mine = ships.get(view.cv); if (view.shop && mine && every('shop', .09)) puff(...dk(mine, ELEV[0] + rn(5), DECK, ELEV[1] + rn(8)), { vx: 2, vy: 8, vz: rn(2), dr: .3, l: 4, s: 7, gr: 8, a: .65, c: SMK, c2: GREY });
  const pl = new Set(); for (const p of view.picks) { // pickups: green coins that face you and sway; '?' until scouted
    pl.add(p.id); let o = picks.get(p.id); if (o && o.k !== p.k) { scene.remove(o.g); o = null; }
    if (!o) { o = { g: coin(p.k), k: p.k }; scene.add(o.g); picks.set(p.id, o); }
    const dx = cam.position.x - p.x, dz = cam.position.z - p.z, d = Math.hypot(dx, dz), k = clamp(d / 1500, 1, 3.2); o.g.visible = d < 9500; o.g.scale.setScalar(k);
    o.g.position.set(p.x, 46 * k + 8 + Math.sin(T * 1.4 + p.id) * 4, p.z); o.g.rotation.y = Math.atan2(dx, dz) + Math.sin(T * 1.1 + p.id) * .5; }
  picks.forEach((o, k) => { if (!pl.has(k)) { for (let i = 0; i < 26; i++) puff(o.g.position.x + rn(50), o.g.position.y + rn(50), o.g.position.z + rn(50), { vx: rn(50), vy: 10 + rn(50), vz: rn(50), dr: 1, l: 1.6, s: 14, gr: 8, a: .9, c: [.55, .95, .68], c2: [.3, .75, .5] }); scene.remove(o.g); picks.delete(k); } });
  view.wx.forEach((w, i) => { const g = wxG[i]; if (!g) return; if (!g.userData.i) { g.position.set(w[0], 0, w[1]); g.userData.i = 1; } g.position.x += (w[0] - g.position.x) * Math.min(1, dt * 2); g.position.z += (w[1] - g.position.z) * Math.min(1, dt * 2); });
  // flak, worked out here from who is in range of whom
  for (const s of view.ships) if (!s.dead) { const d = SHIP[s.type]; for (const q of view.squads) if (q.mine !== s.mine && ['out', 'atk', 'ret'].includes(q.st) && Math.hypot(q.x - s.x, q.z - s.z) < d.aaR * 1.25) { const L = squads.get(q.id); if (L && L.x !== undefined && every('ak' + s.id, .11)) { const x = L.x + rn(150), y = Math.max(20, L.y + rn(80)), z = L.z + rn(150); if (Math.random() < .5) { puff(x, y, z, { l: .15, s: 16, a: 1, c: FIRE }); puff(x, y, z, { vx: 2, l: 4, s: 11, gr: 5, a: .8, c: SMK, c2: GREY }); onEv('flak', Math.hypot(x - cam.position.x, z - cam.position.z)); } const o = ships.get(s.id), m = dk(o, (Math.random() < .5 ? -1 : 1) * d.beam * .5, s.type === 'cv' ? 17 : 11, rn(d.len * .6)); trace(m, [m[0] + (x - m[0]) * 1.1, m[1] + (y - m[1]) * 1.1, m[2] + (z - m[2]) * 1.1], .5, Math.random() < .5 ? [1, .8, .35] : [1, .5, .25]); } } }
}
function events() {
  for (const e of evts.splice(0)) { const k = e[1], far = (x, z) => Math.hypot(x - cam.position.x, z - cam.position.z);
    if (k === 'm') onEv('msg', e[3], e[4]);
    else if (k === 'x') { boom(e[2], e[3], e[4], e[5]); if (e[5] > 2) splash(e[2], e[4], 3); onEv('boom', far(e[2], e[4])); shake(e[2], e[4]); }
    else if (k === 'w') { splash(e[2], e[3], e[4]); onEv('splash', far(e[2], e[3])); }
    else if (k === 'td') { for (let i = 0; i < e[5]; i++) { const o = (i - (e[5] - 1) / 2) * 46; splash(e[2] + Math.cos(e[4]) * o, e[3] + Math.sin(e[4]) * o, .6); } onEv('splash', far(e[2], e[3])); }
    else if (k === 'g') { const big = e[7] > 40, n = big ? 3 : 2; for (let i = 0; i < n; i++) trace([e[2] + rn(30), 16, e[3] + rn(30)], [e[4] + rn(40), 8, e[5] + rn(40)], e[6], [1, .8, .5], Math.hypot(e[2] - e[4], e[3] - e[5]) * .16); for (let i = 0; i < 5; i++) puff(e[2] + rn(20), 17, e[3] + rn(20), { vy: 3, l: i < 2 ? .25 : 2.2, s: big ? 26 : 13, gr: 8, a: .8, c: i < 2 ? FIRE : GREY }); onEv('gun', far(e[2], e[3]), big); }
    else if (k === 'b') { const s = ships.get(e[6]); for (let i = 0; i < e[4]; i++) setTimeout(() => { if (i < e[5] && s) { const q = dk(s, rn(18), DECK, rn(130)); boom(...q, 2); onEv('boom', far(q[0], q[2])); shake(q[0], q[2]); } else { const a = Math.random() * 6.28, r = 55 + Math.random() * 60; splash(e[2] + Math.cos(a) * r, e[3] + Math.sin(a) * r, 2); onEv('splash', far(e[2], e[3])); } }, 250 + i * 190); }
    else if (k === 'sk') { boom(e[2], 20, e[3], 4); onEv('sink', far(e[2], e[3]), e[4]); }
  }
}
function shake(x, z) { camS.shake = Math.max(camS.shake, clamp(1.3 - Math.hypot(x - cam.position.x, z - cam.position.z) / 900, 0, 1)); }

const cT = new THREE.Vector3(), cP = new THREE.Vector3();
function camera(me, dt) {
  if (camS.aim) { const a = camS.aim(); if (a) { const want = Math.atan2(a.x - me.x, -(a.z - me.z)) - me.h, e = wrap(want - camS.yaw); camS.yaw += e * Math.min(1, dt * 2.6); } else camS.aim = null; }
  const y = me.h + camS.yaw, sh = camS.shake = Math.max(0, camS.shake - dt * 1.6), cp = Math.cos(camS.pitch), sp = Math.sin(camS.pitch), D = [Math.sin(y) * cp, -sp, -Math.cos(y) * cp];
  if (camS.mode === 'orbit') { cT.set(me.x, 26 + Math.max(-30, me.hy), me.z); cP.set(cT.x - D[0] * camS.dist, Math.max(7, cT.y - D[1] * camS.dist), cT.z - D[2] * camS.dist); cT.y += camS.dist * .06; }
  else { const q = camS.mode === 'deck' ? dk(me, -14.6, DECK + 4.2, -28) : dk(me, 12.6, DECK + 17.5, 32); cP.set(...q); cT.set(q[0] + D[0] * 100, q[1] + (D[1] + .12) * 100, q[2] + D[2] * 100); }
  cP.x += rn(3) * sh; cP.y += rn(3) * sh; cam.position.copy(cP); cam.lookAt(cT); cam.updateMatrixWorld();
  sunL.target.position.set(me.x, 15, me.z); sunL.position.set(me.x + SUN.x * 360, SUN.y * 360, me.z + SUN.z * 360);
}
let slow = 0, frames = 0;
function render(dt, now) {
  if (!view) return; frames++; if (frames > 60) { slow = slow * .97 + dt * .03; if (slow > .034 && quality > .5 && frames > 200) { quality -= .25; frames = 61; slow = .016; if (quality < .6) R.shadowMap.enabled = false, matV.needsUpdate = true; size(); } }
  dt = Math.min(dt, .1); T += dt; const age = Math.min(.6, (now - viewAt) / 1000), me = updShips(dt, age); if (!me) return;
  updPlanes(dt, age); updMisc(dt, age); camera(me, dt); frameCarrier(me); events(); stepFx(dt);
  U.T.value = T; U.cam.value.copy(cam.position); sky.position.copy(cam.position); clouds.position.x = cam.position.x * .35; clouds.position.z = cam.position.z * .35;
  const wet = view.wx.some(w => Math.hypot(w[0] - me.x, w[1] - me.z) < w[2] * .9) ? .00042 : .00011; fog += (wet - fog) * dt * .5; U.fogD.value = scene.fog.density = fog;
  R.render(scene, cam);
}
const fv = new THREE.Vector3();
function frameCarrier(me) {
  const w = View.w, h = View.h, portrait = w < h;
  let ox = 0;
  cam.setViewOffset(w, h, 0, h * (portrait ? .13 : .06), w, h);
  if (portrait && camS.mode === 'orbit' && document.getElementById('menu').hidden) {
    const d = SHIP[me.type] || SHIP.cv; let lo = Infinity, hi = -Infinity;
    for (const f of [-.5, .5]) for (const side of [-.5, .5]) {
      const p = dk(me, side * d.beam, 12, f * d.len);
      fv.set(p[0], p[1], p[2]).project(cam);
      const x = (fv.x * .5 + .5) * w; lo = Math.min(lo, x); hi = Math.max(hi, x);
    }
    if (Number.isFinite(lo + hi)) ox = (lo + hi) / 2 - w / 2;
  }
  cam.setViewOffset(w, h, ox, h * (portrait ? .13 : .06), w, h);
  cam.updateProjectionMatrix();
}
const pv = new THREE.Vector3();
function project(x, y, z) { pv.set(x, y, z).applyMatrix4(cam.matrixWorldInverse); const b = pv.z > 0; pv.applyMatrix4(cam.projectionMatrix); return { x: (pv.x * .5 + .5) * View.w, y: (-pv.y * .5 + .5) * View.h, back: b }; }
return { drawCoin, set icons(v) { icons = v; }, init, size, reset, feed, render, project, cam: camS, ships, squads, set onEvent(f) { onEv = f; }, warm() { T = 0; } , now: () => T, yaw: () => { const m = [...ships.values()].find(o => o.type === 'cv' && o.mine); return m ? m.h + camS.yaw : 0; } };
})();
