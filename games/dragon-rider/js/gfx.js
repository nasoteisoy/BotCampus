// Dragon Rider drawing: palette pixel buffer and world map (from Sky Islands), Lead: Art's sprite sheets cut by the cell sizes in art/assets.json.
import { HOMES, NESTS, PLAY, ZONE_R, HATCH_TIME, stats } from './rules.js';
export const PALHEX = ['#0f1020', '#2a2c36', '#464956', '#7a7e8c', '#f07a1e', '#ffd23c', '#163a7a', '#1d4f9e', '#2563bf', '#2f7fd6', '#4aa3e6', '#84cdf0', '#ffffff', '#c8dcf0', '#8fa8c8', '#ead8a0', '#bfa46c', '#86cc4c', '#55a83c', '#2f7c36', '#1d5730', '#5cff7a', '#b5683a', '#b8e0f8', '#6b1426', '#b3202a', '#e03c32', '#ff8a70', '#4b2a78', '#8a58c8'];
const [INK, DK, MID, LT, ORG, YEL, DSH, DEEP, SEA, SEAM, SHAL, SHL, WHT, CS, CD, SAND, SDK, GL, GR, GD, FOR, HUD, BRN, SKY, RDK, RMID, RLT, RHI, PDK, PMID] = PALHEX.map((_, i) => i);
export const COL = { INK, DK, MID, LT, ORG, YEL, WHT, SHL, RLT, RHI, SHAL, CS, HUD, SKY };
const NP = PALHEX.length;
export const PAL32 = new Uint32Array(PALHEX.map((h) => { const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16); return (255 << 24 | b << 16 | g << 8 | r) >>> 0; }));
const SHADE = new Uint8Array(NP).map((_, i) => i);
[[SEA, DSH], [DEEP, DSH], [SEAM, DEEP], [SHAL, SEAM], [SHL, SHAL], [WHT, CS], [CS, CD], [SAND, SDK], [SDK, MID], [GL, GR], [GR, GD], [GD, FOR], [FOR, INK], [LT, MID], [MID, DK], [CD, MID], [SKY, SHL], [RHI, RLT], [RLT, RMID], [RMID, RDK], [RDK, INK], [YEL, ORG], [ORG, BRN], [BRN, DK], [DSH, INK], [DK, INK], [HUD, GR], [PMID, PDK], [PDK, INK]].forEach(([a, b]) => { SHADE[a] = b; });
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

// ---------- screen buffer ----------
export const G = { W: 300, H: 600, K: 4, cv: null, cx: null, img: null, fb: null, ib: null };
export function initScreen(cv) { G.cv = cv; G.cx = cv.getContext('2d'); resize(); }
export function resize() {
  const d = window.devicePixelRatio || 1, dw = Math.round(innerWidth * d), dh = Math.round(innerHeight * d);
  G.K = dw < dh ? Math.max(1, Math.round(dw / 300)) : Math.max(1, Math.round(dh / 300));
  G.W = Math.ceil(dw / G.K); G.H = Math.ceil(dh / G.K); G.cv.width = G.W; G.cv.height = G.H;
  G.cv.style.width = (G.W * G.K / d) + 'px'; G.cv.style.height = (G.H * G.K / d) + 'px';
  G.cx.imageSmoothingEnabled = false; G.img = G.cx.createImageData(G.W, G.H); G.fb = new Uint32Array(G.img.data.buffer); G.ib = new Uint8Array(G.W * G.H);
}
export function present() { const { ib, fb } = G; for (let i = 0; i < ib.length; i++) fb[i] = PAL32[ib[i]]; G.cx.putImageData(G.img, 0, 0); }
export const cssToBuf = (x, y) => { const r = G.cv.getBoundingClientRect(); return [(x - r.left) / r.width * G.W, (y - r.top) / r.height * G.H]; };

// ---------- world map (same island generator as Sky Islands; islands sit under the homes and the five nests) ----------
const N = 1024, NM = N - 1; const mapC = new Uint8Array(N * N), speck = new Uint8Array(N * N);
let seed = 4242; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
function hash(x, y) { let h = (x * 374761393 + y * 668265263) ^ 0x5bd1e995; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function lattice(P) { const g = new Float32Array(P * P); for (let i = 0; i < g.length; i++) g[i] = rnd(); return g; }
function fbm(oct) {
  const out = new Float32Array(N * N);
  for (const [P, amp] of oct) {
    const g = lattice(P), s = P / N;
    for (let y = 0; y < N; y++) { const fy = y * s, iy = fy | 0, ty = fy - iy, sy = ty * ty * (3 - 2 * ty), y0 = iy % P * P, y1 = (iy + 1) % P * P;
      for (let x = 0; x < N; x++) { const fx = x * s, ix = fx | 0, tx = fx - ix, sx = tx * tx * (3 - 2 * tx), x0 = ix % P, x1 = (ix + 1) % P;
        const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * sx, b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * sx; out[y * N + x] += amp * (a + (b - a) * sy); } }
  }
  return out;
}
export function buildWorld() {
  const n1 = fbm([[16, 0.55], [32, 0.25], [64, 0.12], [128, 0.08]]), f2 = fbm([[24, 0.6], [64, 0.4]]), f3 = fbm([[8, 0.6], [24, 0.4]]);
  const isl = [...HOMES.map((h) => ({ x: h.x, y: h.y, r: h.r + 18, flat: 50 })), ...NESTS.map((m) => ({ x: m.x, y: m.y, r: m.r + 14, flat: 26 }))];
  const deco = [[250, 520, 18], [774, 520, 18], [420, 610, 10], [604, 414, 10], [250, 880, 20], [774, 150, 20], [240, 150, 14], [784, 880, 14]];
  for (const [x, y, r] of deco) isl.push({ x, y, r, flat: 0 });
  const lvl = new Int8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x; let best = -1e9, bi = null, dIn = 0;
    const re = 0.8 + 0.55 * n1[i];
    for (const o of isl) { const dx = x - o.x, dy = y - o.y; if (Math.abs(dx) > o.r * 1.6 + 40 || Math.abs(dy) > o.r * 1.6 + 40) continue; const d = Math.hypot(dx, dy), r = o.flat && d < o.flat ? o.r * 1.0 : o.r * re; const e = r - d; if (e > best) { best = e; bi = o; dIn = d; } }
    let c;
    if (best < 0 || bi === null) {
      const w = bi === null ? 99 : -best;
      if (w < 3) { c = SHL; if (hash(x, y) < 0.35) c = WHT; } else if (w < 10) c = SHAL; else if (w < 24) c = SEAM;
      else { c = SEA; if (f3[i] > 0.58 && w > 40) c = DEEP; }
      if (w > 12 && hash(x + 7, y * 3) < 0.008) { const v = 1 + (hash(x, y + 9) * 3 | 0); speck[i] = v; speck[y * N + ((x + 1) & NM)] = v; }
      lvl[i] = -1;
    } else {
      const L = Math.min(5, Math.floor(best / 9)); lvl[i] = L;
      if (best < 3) c = SAND; else c = (L & 1) ? GL : GR;
      if (L >= 1 && f2[i] > 0.56 && !(bi.flat && dIn < bi.flat)) { const r = hash(x >> 1, y >> 1); c = r < 0.45 ? FOR : (r < 0.8 ? GD : GR); }
      // nest clearings are sandy so the teal dragon / nests do not get lost over grass (Lead: Art mock note)
      if (bi.flat && dIn < bi.flat * 0.62) { c = hash(x >> 1, y >> 1) < 0.12 ? SDK : SAND; lvl[i] = 9; }
    }
    if (x < PLAY.x0 - 26 || x > PLAY.x1 + 26 || y < PLAY.y0 - 26 || y > PLAY.y1 + 26) { const v = BAYER[(y & 3) * 4 + (x & 3)]; const ex = Math.max(PLAY.x0 - 26 - x, x - PLAY.x1 - 26, PLAY.y0 - 26 - y, y - PLAY.y1 - 26); if (ex > v * 24) c = SHADE[c]; if (ex > 30 + v * 30) c = SHADE[c]; }
    mapC[i] = c;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, L = lvl[i]; if (L < 1 || L === 9) continue; const b = lvl[((y + 1) & NM) * N + x], r = lvl[y * N + ((x + 1) & NM)]; if ((b < L || r < L) && b !== 9 && r !== 9 && mapC[i] !== FOR) mapC[i] = GD; }
}

// ---------- sprites ----------
const nearest = new Map();
function palIndex(r, g, b) { const k = r << 16 | g << 8 | b; let v = nearest.get(k); if (v !== undefined) return v; let bd = 1e9; for (let i = 0; i < NP; i++) { const p = PAL32[i], dr = (p & 255) - r, dg = (p >> 8 & 255) - g, db = (p >> 16 & 255) - b, d = dr * dr + dg * dg + db * db; if (d < bd) { bd = d; v = i; } } nearest.set(k, v); return v; }
function loadIdx(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, im.width, im.height).data, a = new Uint8Array(im.width * im.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] < 128 ? 255 : palIndex(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); res({ w: im.width, h: im.height, a }); }; im.onerror = rej; im.src = src; });
}
function sub(sp, x0, y0, w, h) { const a = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = sp.a[(y0 + y) * sp.w + x0 + x]; return { w, h, a }; }
// a sheet cut into cells of the size assets.json gives: f[row * cols + col]
function cut(sp, meta) { const c = meta.cell, cols = Math.floor(sp.w / c), rows = Math.floor(sp.h / c), f = []; for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) f.push(sub(sp, k * c, r * c, c, c)); return { cell: c, cols, rows, f, meta, at: (col, row) => f[row * cols + col] }; }
export const S = {}; export let META = null;
export async function loadArt() {
  META = await fetch('art/assets.json').then((r) => r.json());
  const names = Object.keys(META.assets);
  const imgs = await Promise.all(names.map((n) => loadIdx('art/' + n)));
  const A = {}; names.forEach((n, i) => { A[n.replace(/\.png$/, '')] = cut(imgs[i], META.assets[n]); });
  S.dragon = { gold: A.dragon_gold_sheet, red: A.dragon_red_sheet, teal: A.dragon_green_sheet };
  S.wild = A.wild_dragon_sheet; S.baby = { fire: A.baby_fire_sheet, moss: A.baby_moss_sheet, tide: A.baby_tide_sheet };
  S.breath = A.fire_breath_sheet; S.puff = A.hit_puff_sheet; S.egg = A.egg_sheet; S.nest = A.nest_sheet;
  S.hatch = { fire: A.hatch_fire_sheet, moss: A.hatch_moss_sheet, tide: A.hatch_tide_sheet };
  S.ship = A.airship_sheet; S.prop = A.airship_prop_sheet || null; S.ring = A.capture_ring_sheet; S.track = A.capture_ring_track; S.icons = A.ui_icons_sheet;
}
export const ICON = { speed: 0, fire: 1, armor: 2, eggs: 3, dragons: 4 };
export const TYPE_COL = { fire: 0, moss: 1, tide: 2 };
export const icon24 = (k, off = false) => S.icons.at(ICON[k], off ? 1 : 0);
export const nestPic = (type, col) => S.nest.at(col, TYPE_COL[type]);
export const eggPic = (type) => S.egg.at(TYPE_COL[type], 0);
export const dragonPic = (k, flap = 2) => S.dragon[k].at(0, flap);
export const babyPic = (type) => S.baby[type].at(0, 1);
export const wildPic = () => S.wild.at(16, 2);
export const shipPic = () => S.ship.at(8, 0);
export const hatchPic = (type, k = 4) => S.hatch[type].at(k, 0);
export const breathPic = () => S.breath.at(0, 1);
export function spriteURL(sp, scale = 2, pad = 0) { const c = document.createElement('canvas'); c.width = (sp.w + pad * 2) * scale; c.height = (sp.h + pad * 2) * scale; const g = c.getContext('2d'); const id = g.createImageData(c.width, c.height), u = new Uint32Array(id.data.buffer);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const sx = Math.floor(x / scale) - pad, sy = Math.floor(y / scale) - pad; if (sx < 0 || sy < 0 || sx >= sp.w || sy >= sp.h) continue; const v = sp.a[sy * sp.w + sx]; if (v !== 255) u[y * c.width + x] = PAL32[v]; }
  g.putImageData(id, 0, 0); return c.toDataURL(); }

// ---------- primitives ----------
function blit(sp, dx, dy, scale = 1, solid = -1) {
  const { W, H, ib } = G; dx = Math.round(dx); dy = Math.round(dy);
  const w = Math.max(1, Math.round(sp.w * scale)), h = Math.max(1, Math.round(sp.h * scale));
  for (let y = 0; y < h; y++) { const sy = dy + y; if (sy < 0 || sy >= H) continue; const ry = ((y / scale) | 0) * sp.w;
    for (let x = 0; x < w; x++) { const sx = dx + x; if (sx < 0 || sx >= W) continue; const c = sp.a[ry + ((x / scale) | 0)]; if (c === 255) continue; ib[sy * W + sx] = solid >= 0 ? solid : c; } }
}
const blitC = (sp, x, y, scale = 1, solid = -1) => blit(sp, x - sp.w * scale / 2, y - sp.h * scale / 2, scale, solid);
function shadowBlit(sp, dx, dy, scale = 1) { const { W, H, ib } = G; dx = Math.round(dx); dy = Math.round(dy); const w = Math.round(sp.w * scale), h = Math.round(sp.h * scale);
  for (let y = 0; y < h; y++) { const sy = dy + y; if (sy < 0 || sy >= H) continue; const ry = ((y / scale) | 0) * sp.w; for (let x = 0; x < w; x++) { const sx = dx + x; if (sx < 0 || sx >= W) continue; if (sp.a[ry + ((x / scale) | 0)] !== 255) { const i = sy * W + sx; ib[i] = SHADE[ib[i]]; } } } }
function px(x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < G.W && y < G.H) G.ib[y * G.W + x] = c; }
// subtle ring on the ground (blue = you, red = rival): a dashed ellipse, the only marker allowed on the board
// thick solid team ring (Lead: Art review 2): 3 px band with a 1 px ink edge, flattened like a ground shadow
function teamRing(x, y, r, c, th = 3) {
  const n = Math.max(24, Math.round(r * 7));
  for (let i = 0; i < n; i++) { const a = i / n * 6.283, ca = Math.cos(a), sa = Math.sin(a) * 0.6;
    for (let k = -1; k <= th; k++) px(x + ca * (r + k), y + sa * (r + k), k === -1 || k === th ? INK : c); }
}
export const DS = 1.5;
const OL = new WeakMap();
function outlineOf(sp) { let o = OL.get(sp); if (o) return o; const { w, h, a } = sp, out = new Uint8Array(w * h).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (a[y * w + x] !== 255) continue; const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || a[y * w + x - 1] === 255 || a[y * w + x + 1] === 255 || a[(y - 1) * w + x] === 255 || a[(y + 1) * w + x] === 255; if (edge) out[y * w + x] = WHT; }
  o = { w, h, a: out }; OL.set(sp, o); return o; }
// Art v2 sheets: column 0 faces DOWN (checked on gold/red/wild/baby/airship), while the metadata says 'clockwise from up'. Add PI so noses point along the heading.
function ringAt(x, y, r, c, dash = 3) { const n = Math.max(16, Math.round(r * 5)); for (let i = 0; i < n; i++) { if (dash && ((i / dash) | 0) % 2) continue; const a = i / n * 6.283; px(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.62, c); } }
const frN = (h, n) => { let a = Math.round(h / (2 * Math.PI) * n) % n; if (a < 0) a += n; return a; };

// ---------- view ----------
// V: { me, flip, camx, camy, shake, now, fx: [], flashes: [] }
export function toScreen(V, x, y) { const s = V.flip ? -1 : 1; return [G.W / 2 + s * (x - V.camx) + V.sx, G.H / 2 + s * (y - V.camy) + V.sy + (V.oy || 0)]; }
export function toWorld(V, bx, by) { const s = V.flip ? -1 : 1; return [V.camx + s * (bx - G.W / 2 - V.sx), V.camy + s * (by - G.H / 2 - V.sy - (V.oy || 0))]; }
const flashOn = (V, o) => o.hitT > 0.06;
const off = (x, y, m = 60) => x < -m || y < -m || x > G.W + m || y > G.H + m;
// pick the frame for a flying creature: wing-flap rows while moving or hovering, glide rows when cruising straight and fast
function wingFrame(sheet, o, now, fast) {
  const m = sheet.meta, nf = m.flap_frames, ng = m.glide_frames, rows = nf + ng;
  const cruising = fast && Math.abs(o.turn || 0) < 0.15;
  const fps = 10 + Math.min(8, (o.speed || 0) / 12);
  const row = cruising && ng ? nf + (Math.floor(now / 160 + (o.id || 0)) % ng) : Math.floor(now / 1000 * fps + (o.id || 0) * 3) % nf;
  return Math.min(rows - 1, row);
}

// soft alpha on the palette buffer: blend the colour toward what is already there, then snap to the nearest palette colour
const RGB = PALHEX.map((h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
function pxA(x, y, c, al) {
  x |= 0; y |= 0; if (x < 0 || y < 0 || x >= G.W || y >= G.H || al <= 0.04) return; const i = y * G.W + x;
  if (al >= 0.96) { G.ib[i] = c; return; }
  const d = RGB[G.ib[i]], q = RGB[c];
  G.ib[i] = palIndex(Math.round(d[0] + (q[0] - d[0]) * al), Math.round(d[1] + (q[1] - d[1]) * al), Math.round(d[2] + (q[2] - d[2]) * al));
}
// fire colour ramp by life t (0 at mouth, 1 at tip) and how hot the pixel is in the sprite (0 cool edge .. 1 white core)
function flameCol(t, hot) {
  if (t < 0.3) return hot > 0.7 ? WHT : hot > 0.3 ? YEL : ORG;
  if (t < 0.6) return hot > 0.7 ? YEL : hot > 0.3 ? ORG : RLT;
  if (t < 0.82) return hot > 0.6 ? ORG : hot > 0.3 ? RLT : RMID;
  return hot > 0.5 ? RLT : hot > 0.25 ? RMID : MID;
}
const HOT = {}; HOT[WHT] = 1; HOT[YEL] = 0.8; HOT[RHI] = 0.65; HOT[ORG] = 0.55; HOT[RLT] = 0.35; HOT[RMID] = 0.2; HOT[RDK] = 0.1; HOT[BRN] = 0.3;
function flameBlit(sp, cx, cy, scale, t, al) {
  const { W, H } = G; const w = Math.max(1, Math.round(sp.w * scale)), h = Math.max(1, Math.round(sp.h * scale)), dx = Math.round(cx - w / 2), dy = Math.round(cy - h / 2);
  for (let y = 0; y < h; y++) { const sy = dy + y; if (sy < 0 || sy >= H) continue; const ry = ((y / scale) | 0) * sp.w;
    for (let x = 0; x < w; x++) { const sx = dx + x; if (sx < 0 || sx >= W) continue; const c = sp.a[ry + ((x / scale) | 0)]; if (c === 255) continue;
      const hot = HOT[c]; if (hot === undefined) { if (t > 0.82) pxA(sx, sy, MID, al * 0.5); continue; }
      pxA(sx, sy, flameCol(t, hot), al); } }
}
const fh = (n) => { let v = Math.imul(n ^ 0x9e3779b9, 2654435761); v ^= v >>> 15; return (v >>> 0) / 4294967296; };
// Lead: Art review 3: fire breath is a stream of fire_breath_sheet puffs that spawn at the mouth, travel along the cone, grow and fade.
// No filled triangle. Damage geometry (rules.js inCone) is unchanged; at most a faint 1 px outline shows the hit area.
function drawBreath(V, P, o, h, range, sc, now, mouth, kind) {
  const [x, y] = P(o.x, o.y), fx = Math.sin(h), fy = -Math.cos(h), rx = Math.cos(h), ry = Math.sin(h);
  const L = range, spread = Math.tan(kind === 'baby' ? 0.5 : 0.42), org = kind === 'rider' ? 12 : 0;
  const col = frN(h, S.breath.meta.angles || S.breath.cols), rows = S.breath.rows;
  const N = Math.max(18, Math.round(L / 2.6)), period = 620, seed = ((o.id || 0) * 31 + (o.team || 0) * 7 + (kind === 'wild' ? 5 : 0)) | 0;
  for (let k = 0; k < N; k++) {
    const u = ((now + fh(k * 3 + seed) * period + k * period / N) % period) / period;
    const d0 = mouth * 0.8, d = d0 + u * (org + L - d0);
    const half = Math.max(2, (d - org + 6) * spread);
    const side = fh(k * 7 + seed + 1) * 2 - 1, jit = Math.sin(now / 110 + k * 2.3) * 0.18 + (fh(k * 11 + seed + Math.floor(now / 90)) - 0.5) * 0.2;
    const w = Math.max(-1, Math.min(1, side * 0.75 + jit)) * half * 0.62;
    const t = Math.min(1, Math.max(0, (d - org) / L));
    const scale = sc * (0.8 + 0.9 * u) * (0.85 + fh(k * 5 + seed) * 0.3);
    const al = (u < 0.08 ? u / 0.08 : 1) * (u > 0.72 ? Math.max(0, 1 - (u - 0.72) / 0.28) : 1);
    const fl = (Math.floor(now / (1000 / (S.breath.meta.fps || 14))) + k) % rows;
    flameBlit(S.breath.at(col, fl), x + fx * d + rx * w, y + fy * d + ry * w, scale, t, al);
  }
  for (let k = 0; k < 2; k++) { const fl = (Math.floor(now / (1000 / (S.breath.meta.fps || 14))) + k) % rows; const dd = mouth * 0.8 + k * 5 * sc;
    flameBlit(S.breath.at(col, fl), x + fx * dd + rx * (k ? 2 : -2) * sc, y + fy * dd + ry * (k ? 2 : -2) * sc, sc * (0.75 - k * 0.1), 0.05, 0.95); }
  // faint 1 px outline of the damage cone, dithered so it stays subtle
  const ox = x + fx * org, oy = y + fy * org, tipHalf = L * spread;
  let n = 0;
  for (const sgn of [-1, 1]) for (let d = 4; d <= L; d += 1, n++) { if (n % 2) continue; const hw = d * spread; pxA(ox + fx * d + rx * hw * sgn, oy + fy * d + ry * hw * sgn, ORG, 0.45); }
  for (let q = -tipHalf; q <= tipHalf; q += 1, n++) { if (n % 2) continue; const dd = Math.sqrt(Math.max(0, L * L - q * q)); pxA(ox + fx * dd + rx * q, oy + fy * dd + ry * q, ORG, 0.4); }
}
// small red edge arrows for enemies that are off screen or hidden under the HUD / behind the shop
function arrow(x, y, dx, dy) {
  for (let k = -6; k <= 5; k++) { const half = Math.round((5 - k) * 0.62); for (let w = -half; w <= half; w++) px(x + dx * k - dy * w, y + dy * k + dx * w, Math.abs(w) === half || k === -6 || k === 5 ? INK : RLT); }
}
function drawArrows(st, V, air) {
  if (V.attract) return;
  const top = (V.hudTop || 0) + 2, bot = G.H - (V.hudBot || 0) - 2, L = 12, Rr = G.W - 12, placed = [];
  for (const a of air) {
    if (!a.enemy) continue; const [x, y] = toScreen(V, a.o.x, a.o.y);
    const hidden = x < 4 || x > G.W - 4 || y < top + 6 || y > bot - 6 || underPanel(V, x, y); if (!hidden) continue;
    const cx = Math.max(L, Math.min(Rr, x)), cy = Math.max(top + 12, Math.min(bot - 12, y));
    if (placed.some((q) => Math.hypot(q[0] - cx, q[1] - cy) < 16)) continue;
    placed.push([cx, cy]);
    const ddx = x - cx, ddy = y - cy, l = Math.hypot(ddx, ddy) || 1; arrow(cx, cy, ddx / l, ddy / l);
  }
}
// HUD panels that can cover a flyer (the mini map): enemies under them count as hidden and get an edge arrow
function underPanel(V, x, y) { for (const q of V.panels || []) if (x > q[0] - 10 && x < q[2] + 10 && y > q[1] - 10 && y < q[3] + 10) return true; return false; }
export function renderTop(st, V) {
  const { W, H, ib } = G, s = V.flip ? -1 : 1, tick = (V.now / 260) | 0, now = V.now, rot = V.flip ? Math.PI : 0;
  V.sx = V.shake ? (Math.random() - 0.5) * V.shake * 2 : 0; V.sy = V.shake ? (Math.random() - 0.5) * V.shake * 2 : 0;
  const ox = Math.floor(V.camx - s * (W / 2 + V.sx)), oy = Math.floor(V.camy - s * (H / 2 + V.sy));
  for (let y = 0; y < H; y++) { const wy = (oy + s * y) & NM, row = wy * N; let o = y * W;
    for (let x = 0; x < W; x++, o++) { const wx = (ox + s * x) & NM, i = row + wx; let c = mapC[i]; const sp = speck[i]; if (sp && ((sp + tick) & 3) !== 0) c = sp === 1 ? SHL : WHT; ib[o] = c; } }
  const P = (x, y) => toScreen(V, x, y), me = V.me;
  // homes: an empty nest where your eggs hatch, ringed blue (you) or red (rival)
  HOMES.forEach((Hm, t) => { const [x, y] = P(Hm.x, Hm.y); if (off(x, y, 90)) return; ringAt(x, y + 4, 30, t === me ? SHAL : RLT, 0);
    const T = st.teams[t]; blitC(nestPic(T.hatch ? T.hatch.type : 'fire', 3), x, y);
    if (T.hatch) { const sh = S.hatch[T.hatch.type], k = Math.min(sh.cols - 1, Math.floor(T.hatch.t / HATCH_TIME * sh.cols)); blitC(sh.at(k, 0), x, y - 4); } });
  // nests: free ones hold a wobbling egg; taken ones are empty with a ring in the owner's colour
  st.nests.forEach((I, i) => {
    const M = NESTS[i], [x, y] = P(M.x, M.y); if (off(x, y, 80)) return;
    const wob = [0, 1, 0, 2][Math.floor(now / 220 + i) % 4];
    if (I.owner >= 0) ringAt(x, y + 3, 24, I.owner === me ? SHAL : RLT, 0);
    blitC(nestPic(M.type, I.owner >= 0 ? (I.lay > (M.guarded ? 5.5 : 8.5) ? wob : 3) : wob), x, y);
    if (I.p > 0 && I.cap !== -1) { const k = Math.min(S.ring.cols - 1, Math.floor(I.p * S.ring.cols)); blitC(S.track.at(0, 0), x, y, 2); blitC(S.ring.at(k, I.cap === me ? 0 : 1), x, y, 2); }
  });
  // loose eggs: bob and blink before they vanish
  for (const e of st.eggs) { const [x, y] = P(e.x, e.y); if (off(x, y)) continue; if (e.t > 20 && Math.floor(now / 120) % 2) continue; ringAt(x, y + 6, 9, YEL, 2); blitC(eggPic(e.type), x, y - 2 - Math.abs(Math.sin(now / 300 + e.id)) * 4); }
  // flying things, with shadows
  const air = [];
  for (const a of st.hunters) { const col = frN(a.h + rot, S.ship.cols); air.push({ o: a, kind: 'hunter', enemy: true, sc: 1, sp: S.ship.at(col, 0), over: S.prop ? S.prop.at(col, Math.floor(now / (1000 / (S.prop.meta.fps || 14))) % S.prop.rows) : null, z: 1, alt: 12 }); }
  for (const b of st.babies) { const sh = S.baby[b.type]; air.push({ o: b, kind: 'baby', sc: DS, sp: sh.at(frN(b.h + rot, sh.cols), wingFrame(sh, b, now, false)), z: 1, alt: 8, ring: b.team === me ? SHAL : RLT, rth: 2, rr: 12, breath: b.fire ? 62 : 0, bs: 0.6 * DS, mouth: 13 * DS, enemy: b.team !== me }); }
  if (st.wild.alive) { const w = st.wild, sh = S.wild; air.push({ o: w, kind: 'wild', sc: DS, sp: sh.at(frN(w.h + rot, sh.cols), wingFrame(sh, { ...w, speed: 50, id: 7 }, now, false)), z: 1, alt: 16, breath: w.fire ? 104 : 0, bs: 1.15 * DS, mouth: 30 * DS, enemy: true }); }
  for (const d of st.dragons) { if (!d.alive) continue; const sh = d.team === me ? S.dragon.gold : S.dragon.red, Sx = stats(st, d.team);
    air.push({ o: d, kind: 'rider', sc: DS, sp: sh.at(frN(d.h + rot, sh.cols), wingFrame(sh, d, now, d.speed > Sx.speed * 0.8)), z: 1, alt: 14, ring: d.team === me ? SHAL : RLT, rth: 3, rr: 23, breath: d.fire ? Sx.range : 0, bs: DS, mouth: 24 * DS, enemy: d.team !== me }); }
  for (const a of air) { const [x, y] = P(a.o.x, a.o.y); if (off(x, y)) continue; if (a.ring !== undefined) teamRing(x, y + a.alt * 0.5, a.rr, a.ring, a.rth); shadowBlit(a.sp, x - a.sp.w * a.sc / 2 + a.alt * 0.6, y - a.sp.h * a.sc / 2 + a.alt, a.sc); }
  for (const a of air) { const [x, y] = P(a.o.x, a.o.y); if (off(x, y)) continue; const fl = flashOn(V, a.o) && Math.floor(now / 50) % 2; blitC(a.sp, x, y, a.sc); if (a.over) blitC(a.over, x, y, a.sc); if (a.breath) drawBreath(V, P, a.o, a.o.h + rot, a.breath, a.bs, now, a.mouth, a.kind); }
  drawArrows(st, V, air);
  drawFx(V, P);
}
function drawFx(V, P) {
  for (const f of V.fx) {
    if (f.t < 0) continue; const [x, y] = P(f.x, f.y);
    if (f.k === 'puff') { const n = S.puff.cols, fr = Math.min(n - 1, Math.floor(f.t * (S.puff.meta.fps || 16))); blitC(S.puff.at(fr, 0), x, y, f.big ? 1.2 : 0.6); }
    else if (f.k === 'spark') px(x, y, f.t < 0.08 ? WHT : YEL);
    else if (f.k === 'ember') { px(x, y, f.t < 0.15 ? YEL : ORG); px(x + 1, y, ORG); }
    else if (f.k === 'smoke') { const c = f.t < 0.4 ? MID : LT; px(x, y, c); px(x + 1, y, c); px(x, y + 1, c); px(x + 1, y + 1, c); }
    else if (f.k === 'egg') blitC(eggPic(f.type), x, y - f.t * 40, 1 + f.t * 0.6);
    else if (f.k === 'ring') { const r = f.t * 90, n = 28; for (let i = 0; i < n; i++) { const a = i / n * 6.283; px(x + Math.cos(a) * r, y + Math.sin(a) * r, f.c); } }
  }
}
// start-screen backdrop: the same scene, dimmed
export function renderAttract(V) { V.attract = true; renderTop(V.st, V); const ib = G.ib; for (let i = 0; i < ib.length; i++) ib[i] = SHADE[ib[i]]; }
