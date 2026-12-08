// Tile-free jungle floor (prototype). ONE continuous ground mesh (vertex-coloured moss, grass, dirt and leaf litter with gentle height noise)
// reaching far past the board, with: sunlit clearings where the play spots are, worn dirt paths between side-by-side spots,
// real craters (rocky rim, dark water and mist) for the middle hole and for sunk tiles, and instanced trees, bushes, ferns and roots.
// Visual only: it reads tile positions and never changes the game state. Everything is instanced; the tree count is capped.
import * as THREE from '../shared/three.module.min.js';

const key = (x, y) => x + ',' + y;
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
const fbm = (x, y) => 0.55 * vnoise(x, y) + 0.3 * vnoise(x * 2.1 + 5.2, y * 2.1 + 1.3) + 0.15 * vnoise(x * 4.3 + 9.1, y * 4.3 + 3.7);
const rng = (s) => () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
const C = (hex) => new THREE.Color(hex);
const mix = (o, c, t) => { o.r += (c.r - o.r) * t; o.g += (c.g - o.g) * t; o.b += (c.b - o.b) * t; };

const PAL = { moss: C(0x2f6a2a), mossLo: C(0x1f4a22), grass: C(0x5a9a34), litter: C(0x8a5a2a), litter2: C(0x9a6a30), dirtPatch: C(0x6e5232), speck: C(0xc2aa3c),
  clear: C(0x86b348), clear2: C(0x9cc254), path: C(0x8f7a4a), path2: C(0x78643a), rock: C(0x5c5a52), rim: C(0x9a988a), pit: C(0x103439) };
const GRID = 200, WA = 9.6, WB = 30.4; // grid cells across, and the warp that packs the vertices tight in the middle and wide at the edges
const warp = (u) => u * WA + Math.sign(u) * Math.pow(Math.abs(u), 5) * WB;

function merge(parts) { // flat-coloured parts -> one geometry
  const pos = [], nor = [], col = [];
  for (const { geo, color, m } of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); if (m) g.applyMatrix4(m); g.computeVertexNormals();
    const p = g.getAttribute('position'), n = g.getAttribute('normal'); const c = new THREE.Color(color);
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); col.push(c.r, c.g, c.b); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const T4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

function mistTexture() { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31); gr.addColorStop(0, 'rgba(190,240,235,.85)'); gr.addColorStop(0.6, 'rgba(120,200,200,.35)'); gr.addColorStop(1, 'rgba(120,200,200,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }

export function createTerrain(scene, { S, wx, wz }) {
  const group = new THREE.Group(); scene.add(group);
  // ---- the ground: one mesh ----
  const N = GRID, V = (N + 1) * (N + 1);
  const lx = new Float32Array(N + 1), lz = new Float32Array(N + 1); for (let i = 0; i <= N; i++) { lx[i] = warp(i / N * 2 - 1); lz[i] = lx[i]; }
  const gp = new Float32Array(V * 3), gc = new Float32Array(V * 3); const idx = new Uint32Array(N * N * 6);
  for (let j = 0, k = 0; j <= N; j++) for (let i = 0; i <= N; i++, k += 3) { gp[k] = lx[i]; gp[k + 1] = 0; gp[k + 2] = lz[j]; }
  for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d; }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gp, 3)); gg.setAttribute('color', new THREE.BufferAttribute(gc, 3)); gg.setIndex(new THREE.BufferAttribute(idx, 1));
  const ground = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 })); ground.receiveShadow = true; ground.frustumCulled = false; group.add(ground);

  // ---- instanced scenery ----
  const mk = (geo, cap, mat) => { const m = new THREE.InstancedMesh(geo, mat, cap); m.frustumCulled = false; m.count = 0; group.add(m); return m; };
  const vcMat = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
  const tree = merge([{ geo: new THREE.CylinderGeometry(0.05, 0.09, 1.0, 5), color: 0x5a3d24, m: T4(0, 0.5, 0) }, { geo: new THREE.IcosahedronGeometry(0.55, 0), color: 0xb9d6a4, m: T4(0, 1.25, 0, 0, 0, 0, 1, 0.85, 1) }, { geo: new THREE.IcosahedronGeometry(0.4, 0), color: 0xd3e8bc, m: T4(0.28, 1.0, 0.1) }, { geo: new THREE.IcosahedronGeometry(0.36, 0), color: 0xa8cc93, m: T4(-0.26, 1.05, -0.12) }, { geo: new THREE.IcosahedronGeometry(0.3, 0), color: 0xe0f0c8, m: T4(0.04, 1.62, 0.04) }]);
  const bush = merge([{ geo: new THREE.IcosahedronGeometry(0.2, 0), color: 0x8fbf74, m: T4(0, 0.13, 0, 0, 0, 0, 1, 0.75, 1) }, { geo: new THREE.IcosahedronGeometry(0.14, 0), color: 0x6fa85c, m: T4(0.14, 0.1, 0.06) }, { geo: new THREE.IcosahedronGeometry(0.12, 0), color: 0xa6d18a, m: T4(-0.12, 0.09, -0.07) }]);
  const fernParts = []; for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; const h = 0.28 + (i % 3) * 0.06; const g = new THREE.ConeGeometry(0.05, h, 4); g.translate(0, h / 2, 0); fernParts.push({ geo: g, color: i % 2 ? 0x6fb04a : 0x8fcf5c, m: T4(Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04, Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75, 1, 1, 0.55) }); }
  const fern = merge(fernParts);
  const rock = merge([{ geo: new THREE.DodecahedronGeometry(0.1, 0), color: 0xffffff, m: T4(0, 0.04, 0, 0, 0, 0, 1, 0.7, 1) }]);
  const rootG = new THREE.ConeGeometry(0.035, 0.34, 4); rootG.rotateZ(Math.PI / 2); rootG.translate(0.17, 0.02, 0); const root = merge([{ geo: rootG, color: 0x6a4a2a }]);
  const trees = mk(tree, 420, vcMat()); trees.castShadow = true;
  const bushes = mk(bush, 340, vcMat()), ferns = mk(fern, 320, vcMat()), rocks = mk(rock, 120, vcMat()), roots = mk(root, 140, vcMat());
  const discG = new THREE.CircleGeometry(1, 20); discG.rotateX(-Math.PI / 2);
  const water = mk(discG, 24, new THREE.MeshStandardMaterial({ color: 0x0f4a52, roughness: 0.12, metalness: 0.25, emissive: 0x0b5a62, emissiveIntensity: 0.7 }));
  const mist = mk(discG, 24, new THREE.MeshBasicMaterial({ map: mistTexture(), color: 0xa8ece6, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })); mist.renderOrder = 2;

  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3(), E = new THREE.Euler(), col = new THREE.Color();
  const put = (im, i, x, y, z, ry, sx, sy = sx, sz = sx) => { Q.setFromEuler(E.set(0, ry, 0)); M4.compose(P.set(x, y, z), Q, SC.set(sx, sy, sz)); im.setMatrixAt(i, M4); };

  let curKey = '', ctr = { x: 0, z: 0 }, shapeKey = null;
  function update(list, sunk = [], shape = '') {
    const sig = shape + '#' + list.map((c) => key(c.x, c.y)).sort().join(';') + '|' + sunk.map((c) => key(c.x, c.y)).sort().join(';'); if (sig === curKey) return; curKey = sig;
    const occ = new Set(list.map((c) => key(c.x, c.y)));
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const c of list) { x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y); }
    if (shapeKey !== shape) { shapeKey = shape; ctr = { x: (wx(x0) + wx(x1)) / 2, z: (wz(y0) + wz(y1)) / 2 }; } // centre once per map shape so the ground never shimmers when tiles sink
    // enclosed empty cells (the middle hole) + sunk cells = craters
    const bx0 = x0 - 2, bx1 = x1 + 2, by0 = y0 - 2, by1 = y1 + 2; const outside = new Set([key(bx0, by0)]); const q = [[bx0, by0]];
    while (q.length) { const [x, y] = q.pop(); for (const [dx, dy] of DIRS) { const nx = x + dx, ny = y + dy; if (nx < bx0 || nx > bx1 || ny < by0 || ny > by1) continue; const k = key(nx, ny); if (occ.has(k) || outside.has(k)) continue; outside.add(k); q.push([nx, ny]); } }
    const holes = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = key(x, y); if (!occ.has(k) && !outside.has(k)) holes.push({ x, y }); }
    for (const c of sunk) if (!occ.has(key(c.x, c.y)) && !holes.some((h) => h.x === c.x && h.y === c.y)) holes.push(c);
    const D = 0.78;
    const TL = list.map((c) => ({ x: wx(c.x), z: wz(c.y), p: hash(c.x * 3.1, c.y * 5.7) * 6.28, p2: hash(c.y * 2.3, c.x * 7.9) * 6.28, gx: c.x, gy: c.y }));
    const CR = holes.map((c) => ({ x: wx(c.x), z: wz(c.y), p: hash(c.x * 1.7, c.y * 9.1) * 6.28, p2: hash(c.y * 4.1, c.x * 3.3) * 6.28 }));
    const PA = []; for (const c of list) for (const [dx, dy] of [[1, 0], [0, 1]]) if (occ.has(key(c.x + dx, c.y + dy))) PA.push({ ax: wx(c.x), az: wz(c.y), bx: wx(c.x + dx), bz: wz(c.y + dy), s: hash(c.x * 9.3 + dx, c.y * 4.7 + dy) * 9 });
    const R0 = 0.62, near2 = 36; // only look at features within 6 units of a vertex
    const h = new Float32Array(V);
    for (let j = 0, k = 0, v = 0; j <= N; j++) for (let i = 0; i <= N; i++, k += 3, v++) {
      const x = lx[i] + ctr.x, z = lz[j] + ctr.z;
      const n1 = fbm(x * 0.55, z * 0.55), n2 = fbm(x * 1.7 + 20, z * 1.7), n3 = fbm(x * 0.3 + 40, z * 0.3 + 9);
      let hh = (n1 - 0.5) * 0.24 - 0.05 + (n2 - 0.5) * 0.05;
      col.copy(PAL.mossLo); mix(col, PAL.moss, sm(0.3, 0.7, n1)); mix(col, PAL.grass, sm(0.55, 0.8, n3) * 0.7);
      mix(col, PAL.litter, sm(0.6, 0.78, n2) * 0.5); if (n2 > 0.66) mix(col, PAL.litter2, 0.25 * hash(x * 9, z * 9)); mix(col, PAL.dirtPatch, sm(0.66, 0.8, n3) * 0.7);
      if (hash(Math.floor(x * 11), Math.floor(z * 11)) > 0.955) mix(col, PAL.speck, 0.45);
      let cw = 0, pw = 0, crw = 0, cH = 0;
      const dcx = x - ctr.x, dcz = z - ctr.z;
      if (dcx * dcx + dcz * dcz < 120) {
        for (const t of TL) { const dx = x - t.x, dz = z - t.z; if (dx * dx + dz * dz > 1.3) continue; const a = Math.atan2(dz, dx); const wob = 1 + 0.07 * Math.sin(3 * a + t.p) + 0.045 * Math.sin(5 * a + t.p2); const rr = Math.pow(Math.pow(Math.abs(dx), 3.2) + Math.pow(Math.abs(dz), 3.2), 1 / 3.2) / (R0 * wob); const c = 1 - sm(0.8, 1.15, rr); if (c > cw) cw = c; }
        for (const p of PA) { const vx = p.bx - p.ax, vz = p.bz - p.az; const wx_ = x - p.ax, wz_ = z - p.az; const tt = Math.max(0, Math.min(1, (wx_ * vx + wz_ * vz) / (vx * vx + vz * vz))); const dx = wx_ - vx * tt, dz = wz_ - vz * tt; const d2 = dx * dx + dz * dz; if (d2 > 0.1) continue; const hw = 0.145 + 0.035 * Math.sin(tt * 9 + p.s); const d = Math.sqrt(d2) + (vnoise(x * 5, z * 5) - 0.5) * 0.16 + Math.sin(tt * 7 + p.s * 2) * 0.03; const pv = 1 - sm(hw * 0.3, hw * 1.1, Math.abs(d)); if (pv > pw) pw = pv; }
        for (const c of CR) {
          const dx = x - c.x, dz = z - c.z; const d2 = dx * dx + dz * dz; if (d2 > 1.4) continue; const a = Math.atan2(dz, dx); const R = 0.56 * (1 + 0.08 * Math.sin(3 * a + c.p) + 0.05 * Math.sin(6 * a + c.p2)); const t = Math.sqrt(d2) / R;
          const w = 1 - sm(1.0, 1.55, t); if (w > crw) crw = w;
          cH += -D * (1 - sm(0.5, 1.0, t)) + 0.09 * Math.exp(-Math.pow((t - 1.07) / 0.2, 2));
          mix(col, PAL.rock, sm(1.45, 1.0, t) * 0.9); mix(col, PAL.rim, Math.exp(-Math.pow((t - 1.08) / 0.16, 2)) * 0.8 * (0.6 + 0.4 * hash(x * 13, z * 13))); mix(col, PAL.pit, sm(0.85, 0.35, t));
        }
      }
      const flat = Math.max(cw, pw * 0.9) * (1 - crw);
      hh = hh * (1 - flat) + (-0.012) * flat; hh = hh * (1 - crw * 0.9) + cH - pw * 0.012;
      if (cw > 0) { const cc = C(0).copy(PAL.clear); mix(cc, PAL.clear2, sm(0.35, 0.8, n2)); mix(col, cc, cw * 0.92 * (1 - crw)); }
      if (pw > 0) { const pc = C(0).copy(PAL.path); mix(pc, PAL.path2, sm(0.4, 0.8, n2)); mix(col, pc, pw * 0.6 * (1 - crw)); }
      h[v] = hh; gp[k + 1] = hh; gc[k] = col.r; gc[k + 1] = col.g; gc[k + 2] = col.b;
    }
    gg.attributes.position.needsUpdate = true; gg.attributes.color.needsUpdate = true; gg.computeVertexNormals();
    ground.position.set(ctr.x, 0, ctr.z); // vertices are local; the noise above used world coordinates
    for (const o of [ground]) o.updateMatrixWorld(true);

    // ---- scenery ----
    const rnd = rng(1234 + list.length * 7); let ti = 0, bi = 0, fi = 0, ri = 0, oi = 0, wi = 0;
    const nearestTile = (x, z) => { let d = 1e9; for (const t of TL) d = Math.min(d, Math.hypot(x - t.x, z - t.z)); return d; };
    const nearPath = (x, z) => { let d = 1e9; for (const p of PA) { const vx = p.bx - p.ax, vz = p.bz - p.az; const tt = Math.max(0, Math.min(1, ((x - p.ax) * vx + (z - p.az) * vz) / (vx * vx + vz * vz))); d = Math.min(d, Math.hypot(x - p.ax - vx * tt, z - p.az - vz * tt)); } return d; };
    const nearCrater = (x, z) => { let d = 1e9; for (const c of CR) d = Math.min(d, Math.hypot(x - c.x, z - c.z)); return d; };
    const groundY = (x, z) => { const fx = x - ctr.x, fz = z - ctr.z; const f = (u) => { let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (lx[m] > u) hi = m; else lo = m; } return lo; }; if (Math.abs(fx) > 39 || Math.abs(fz) > 39) return 0; return h[f(fz) * (N + 1) + f(fx)] || 0; };
    // craters: rocks on the rim, dark water + mist at the bottom
    for (const c of CR) {
      if (wi < 24) { put(water, wi, c.x, -D + 0.12, c.z, 0, 0.36); put(mist, wi, c.x, -D + 0.3, c.z, 0, 0.5); wi++; }
      for (let r = 0; r < 8 && oi < 120; r++) { const a = r / 8 * 6.28 + c.p; const rr = 0.62 + 0.06 * Math.sin(r * 2.3); const s = 0.9 + hash(r, c.p) * 1.1; const px = c.x + Math.cos(a) * rr, pz = c.z + Math.sin(a) * rr; put(rocks, oi, px, 0.02, pz, a * 3, s, s * (0.7 + hash(c.p, r)), s); col.setScalar(0.55 + 0.4 * hash(r * 3, c.p)); rocks.setColorAt(oi, col); oi++; }
    }
    // thickets on grid corners (the old grid points become small clumps of bushes, ferns and a young tree)
    for (let cy = by0; cy <= by1 + 1; cy++) for (let cx = bx0; cx <= bx1 + 1; cx++) {
      let k = 0; for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) if (occ.has(key(cx + dx, cy + dy))) k++;
      if (!k) continue; const px = wx(cx) - S / 2, pz = wz(cy) - S / 2; if (nearCrater(px, pz) < 0.72) continue; const r = hash(cx * 7.1, cy * 13.3);
      if (bi < 340) { put(bushes, bi, px + 0.03, groundY(px, pz), pz, r * 6.28, 0.62 + r * 0.3, 0.6 + r * 0.3, 0.62 + r * 0.25); col.setHSL(0.27 + r * 0.06, 0.5, 0.36 + r * 0.1); bushes.setColorAt(bi++, col); }
      if (bi < 340 && k < 4) { put(bushes, bi, px - 0.1, groundY(px, pz), pz + 0.08, r * 9, 0.5, 0.5, 0.5); col.setHSL(0.25 + r * 0.05, 0.5, 0.32 + r * 0.1); bushes.setColorAt(bi++, col); }
      if (fi < 320) { put(ferns, fi, px + 0.16, groundY(px, pz), pz - 0.08, r * 7, 0.5); col.setHSL(0.3, 0.55, 0.36 + r * 0.1); ferns.setColorAt(fi++, col); }
      if (k <= 2 && ti < 420) { put(trees, ti, px - 0.04, groundY(px, pz), pz - 0.05, r * 5, 0.32 + r * 0.12); col.setHSL(0.27 + r * 0.05, 0.5, 0.3 + r * 0.1); trees.setColorAt(ti++, col); }
    }
    // ferns and roots along the path sides
    for (const p of PA) {
      const vx = p.bx - p.ax, vz = p.bz - p.az, L = Math.hypot(vx, vz), nx = -vz / L, nz = vx / L;
      for (let s = 0; s < 5; s++) for (const side of [-1, 1]) {
        const tt = 0.2 + s * 0.15 + hash(s, p.s * side) * 0.06, off = side * (0.23 + hash(p.s, s * side) * 0.1); const px = p.ax + vx * tt + nx * off, pz = p.az + vz * tt + nz * off;
        if (nearTileClear(px, pz)) continue;
        if (s % 2 === 0 && fi < 320) { put(ferns, fi, px, groundY(px, pz), pz, hash(s, side) * 6, 0.42 + hash(s * 3, side) * 0.2); col.setHSL(0.29, 0.55, 0.34 + hash(s, p.s) * 0.12); ferns.setColorAt(fi++, col); }
        else if (ri < 140) { put(roots, ri, px - nx * side * 0.1, groundY(px, pz) + 0.01, pz - nz * side * 0.1, Math.atan2(-nz * side, nx * side) + (hash(s, side) - 0.5) * 0.8, 0.8 + hash(s, p.s) * 0.8); col.setScalar(0.8 + 0.3 * hash(s, side)); roots.setColorAt(ri++, col); }
      }
    }
    function nearTileClear(px, pz) { for (const t of TL) { const dx = Math.abs(px - t.x), dz = Math.abs(pz - t.z); if (dx < 0.54 && dz < 0.54) return true; } return false; }
    // dense bushes/ferns in the wider gaps between spots that are not joined by a path
    for (let n = 0; n < 900 && bi < 200; n++) {
      const t = TL[Math.floor(rnd() * TL.length)]; const a = rnd() * 6.28, rr = 0.62 + rnd() * 1.6; const px = t.x + Math.cos(a) * rr, pz = t.z + Math.sin(a) * rr;
      if (nearestTile(px, pz) < 0.92 || nearPath(px, pz) < 0.34 || nearCrater(px, pz) < 0.9) continue;
      const r = rnd(); put(bushes, bi, px, groundY(px, pz), pz, r * 6.28, 0.6 + r * 0.5, 0.6 + r * 0.45, 0.6 + r * 0.5); col.setHSL(0.26 + r * 0.07, 0.5, 0.33 + r * 0.1); bushes.setColorAt(bi++, col);
      if (rnd() < 0.5 && fi < 320) { put(ferns, fi, px + 0.1, groundY(px, pz), pz, r * 5, 0.5 + r * 0.2); col.setHSL(0.3, 0.55, 0.36); ferns.setColorAt(fi++, col); }
    }
    // the jungle keeps going: trees and canopy out past the board, bigger and bigger toward the fog (capped)
    const placed = [];
    for (let n = 0; n < 4000 && ti < 420; n++) {
      const d0 = 2.6 + Math.pow(rnd(), 0.8) * 34, a = rnd() * 6.28; const px = ctr.x + Math.cos(a) * (d0 + 3), pz = ctr.z + Math.sin(a) * (d0 + 3);
      if (nearestTile(px, pz) < 2.7) continue; if (placed.some(([qx, qz, qr]) => Math.hypot(px - qx, pz - qz) < qr)) continue;
      const far = sm(5, 26, nearestTile(px, pz)); const s = 0.75 + far * 1.5 + rnd() * 0.4; placed.push([px, pz, 0.55 * s + 0.3]);
      put(trees, ti, px, groundY(px, pz), pz, rnd() * 6.28, s); col.setHSL(0.26 + rnd() * 0.07, 0.5, 0.3 + rnd() * 0.12 - far * 0.03); trees.setColorAt(ti++, col);
    }
    trees.count = ti; bushes.count = bi; ferns.count = fi; rocks.count = oi; roots.count = ri; water.count = wi; mist.count = wi;
    for (const m of [trees, bushes, ferns, rocks, roots, water, mist]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  return { update, get center() { return ctr; }, counts: () => ({ trees: trees.count, bushes: bushes.count, ferns: ferns.count, rocks: rocks.count, roots: roots.count }) };
}
