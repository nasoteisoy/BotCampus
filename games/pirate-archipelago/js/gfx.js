// Pirate Archipelago drawing: the Sky Islands palette pixel buffer, a world map built from the rules' islands, and the pirate sprite sheets.
// Frame sizes, angle counts and pivots are read from art/assets.json at load time (Lead: Art re-runs the art in place), never hardcoded here.
import { HOMES, PORTS, ROCKS, PLAY } from './rules.js';
export const PALHEX = ['#0f1020', '#2a2c36', '#464956', '#7a7e8c', '#f07a1e', '#ffd23c', '#163a7a', '#1d4f9e', '#2563bf', '#2f7fd6', '#4aa3e6', '#84cdf0', '#ffffff', '#c8dcf0', '#8fa8c8', '#ead8a0', '#bfa46c', '#86cc4c', '#55a83c', '#2f7c36', '#1d5730', '#5cff7a', '#b5683a', '#b8e0f8', '#6b1426', '#b3202a', '#e03c32', '#ff8a70', '#6e3f26', '#d8a45e'];
const [INK, DK, MID, LT, ORG, YEL, DSH, DEEP, SEA, SEAM, SHAL, SHL, WHT, CS, CD, SAND, SDK, GL, GR, GD, FOR, HUD, BRN, SKY, RDK, RMID, RLT, RHI, WDK, WLT] = PALHEX.map((_, i) => i);
export const COL = { INK, WHT, RLT, SHAL, YEL };
const NP = PALHEX.length;
export const PAL32 = new Uint32Array(PALHEX.map((h) => { const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16); return (255 << 24 | b << 16 | g << 8 | r) >>> 0; }));
const SHADE = new Uint8Array(NP).map((_, i) => i);
[[SEA, DSH], [DEEP, DSH], [SEAM, DEEP], [SHAL, SEAM], [SHL, SHAL], [WHT, CS], [CS, CD], [SAND, SDK], [SDK, MID], [GL, GR], [GR, GD], [GD, FOR], [FOR, INK], [LT, MID], [MID, DK], [CD, MID], [SKY, SHL], [RHI, RLT], [RLT, RMID], [RMID, RDK], [RDK, INK], [YEL, ORG], [ORG, BRN], [BRN, DK], [DSH, INK], [DK, INK], [HUD, GR], [WLT, WDK], [WDK, INK]].forEach(([a, b]) => { SHADE[a] = b; });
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

// ---------- world map ----------
const N = 1024, NM = N - 1; const mapC = new Uint8Array(N * N), speck = new Uint8Array(N * N);
export const isWater = (x, y) => { const c = mapC[((y | 0) & NM) * N + ((x | 0) & NM)]; return c === SEA || c === DEEP || c === SEAM || c === SHAL || c === SHL || c === WHT || c === DSH; };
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
  // coast stays close to the rules' no-sail radius so boats never look like they sail on land
  const isl = [...HOMES.map((h) => ({ x: h.x, y: h.y, r: h.land + 12, flat: 40 })), ...PORTS.map((p) => ({ x: p.x, y: p.y, r: p.land + 8, flat: 22 })), ...ROCKS.map(([x, y, r]) => ({ x, y, r, flat: 0 }))];
  const lvl = new Int8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x; let best = -1e9, bi = null, dIn = 0;
    const re = 0.8 + 0.28 * n1[i];
    for (const o of isl) { const dx = x - o.x, dy = y - o.y; if (Math.abs(dx) > o.r * 1.4 + 40 || Math.abs(dy) > o.r * 1.4 + 40) continue; const d = Math.hypot(dx, dy), r = o.flat && d < o.flat ? o.r : o.r * re; const e = r - d; if (e > best) { best = e; bi = o; dIn = d; } }
    let c;
    if (best < 0 || bi === null) {
      const w = bi === null ? 99 : -best;
      if (w < 3) { c = SHL; if (hash(x, y) < 0.35) c = WHT; } else if (w < 10) c = SHAL; else if (w < 24) c = SEAM;
      else { c = SEA; if (f3[i] > 0.58 && w > 40) c = DEEP; if (f3[i] > 0.66 && w > 60) c = DEEP; }
      if (w > 12 && hash(x + 7, y * 3) < 0.008) { const v = 1 + (hash(x, y + 9) * 3 | 0); speck[i] = v; speck[y * N + ((x + 1) & NM)] = v; }
      lvl[i] = -1;
    } else {
      const L = Math.min(5, Math.floor(best / 9)); lvl[i] = L;
      if (best < 3) c = SAND; else c = (L & 1) ? GL : GR;
      if (L >= 1 && f2[i] > 0.56 && !(bi.flat && dIn < bi.flat)) { const r = hash(x >> 1, y >> 1); c = r < 0.45 ? FOR : (r < 0.8 ? GD : GR); }
      if (bi.flat && dIn < bi.flat * 0.62) { c = hash(x >> 1, y >> 1) < 0.12 ? GL : GR; lvl[i] = 9; }
    }
    if (x < PLAY.x0 - 26 || x > PLAY.x1 + 26 || y < PLAY.y0 - 26 || y > PLAY.y1 + 26) { const v = BAYER[(y & 3) * 4 + (x & 3)]; const ex = Math.max(PLAY.x0 - 26 - x, x - PLAY.x1 - 26, PLAY.y0 - 26 - y, y - PLAY.y1 - 26); if (ex > v * 24) c = SHADE[c]; if (ex > 30 + v * 30) c = SHADE[c]; }
    mapC[i] = c;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, L = lvl[i]; if (L < 1 || L === 9) continue; const b = lvl[((y + 1) & NM) * N + x], r = lvl[y * N + ((x + 1) & NM)]; if ((b < L || r < L) && b !== 9 && r !== 9 && mapC[i] !== FOR) mapC[i] = GD; }
}

// ---------- sprites (layout from art/assets.json) ----------
const nearest = new Map();
function palIndex(r, g, b) { const k = r << 16 | g << 8 | b; let v = nearest.get(k); if (v !== undefined) return v; let bd = 1e9; for (let i = 0; i < NP; i++) { const p = PAL32[i], dr = (p & 255) - r, dg = (p >> 8 & 255) - g, db = (p >> 16 & 255) - b, d = dr * dr + dg * dg + db * db; if (d < bd) { bd = d; v = i; } } nearest.set(k, v); return v; }
function loadIdx(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, im.width, im.height).data, a = new Uint8Array(im.width * im.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] < 128 ? 255 : palIndex(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); res({ w: im.width, h: im.height, a }); }; im.onerror = rej; im.src = src; });
}
function sub(sp, x0, y0, w, h) { const a = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = sp.a[(y0 + y) * sp.w + x0 + x]; return { w, h, a }; }
// cut a sheet into cells, row by row; cols and rows come from the real image size / the cell size in assets.json
function cut(sp, m) { const c = m.cell, cols = Math.floor(sp.w / c), rows = Math.floor(sp.h / c), out = []; for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) out.push(sub(sp, k * c, r * c, c, c)); out.cols = cols; out.rows = rows; out.cell = c; out.pivot = m.pivot || [c / 2, c / 2]; out.meta = m; return out; }
export const S = {}; export let META = null;
const SHEETS = ['ship_blue', 'ship_red', 'sloop_blue', 'sloop_red', 'ship_sink_blue', 'ship_sink_red', 'sloop_sink_blue', 'sloop_sink_red', 'cannonball', 'fireshot', 'smoke', 'splash', 'wake', 'explosion', 'port', 'fort', 'chest', 'ui_icons', 'capture_ring'];
export async function loadArt() {
  META = await fetch('art/assets.json').then((r) => r.json());
  const imgs = await Promise.all(SHEETS.map((n) => loadIdx('art/' + n + '_sheet.png')));
  SHEETS.forEach((n, i) => { S[n] = cut(imgs[i], META.assets[n + '_sheet.png']); });
  stripFortRing(S.fort);
  // v2 art: V-shaped wake per heading (falls back to the round wake_sheet when the file is missing)
  const wm = META.assets['wake_heading_sheet.png'];
  if (wm) { try { S.wake_heading = cut(await loadIdx('art/wake_heading_sheet.png'), wm); } catch (e) { S.wake_heading = null; } }
}
export function spriteURL(sp, scale = 2, pad = 0) { const c = document.createElement('canvas'); c.width = (sp.w + pad * 2) * scale; c.height = (sp.h + pad * 2) * scale; const g = c.getContext('2d'); const id = g.createImageData(c.width, c.height), u = new Uint32Array(id.data.buffer);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const sx = Math.floor(x / scale) - pad, sy = Math.floor(y / scale) - pad; if (sx < 0 || sy < 0 || sx >= sp.w || sy >= sp.h) continue; const v = sp.a[sy * sp.w + sx]; if (v !== 255) u[y * c.width + x] = PAL32[v]; }
  g.putImageData(id, 0, 0); return c.toDataURL(); }
// helpers the HUD uses to pick frames without knowing the sheet layout
const angN = (sh) => sh.meta.angles || sh.meta.aims || sh.cols;
export const frameAt = (sh, h, row = 0) => { const n = angN(sh); let a = Math.round(h / (2 * Math.PI) * n) % n; if (a < 0) a += n; return sh[row * sh.cols + a]; };
export const rowOf = (sh, name) => Math.max(0, (sh.meta.rows || []).indexOf(name));
export const iconOf = (name, off = false) => { const sh = S.ui_icons, i = sh.meta.cols.indexOf(name); return sh[(off ? 1 : 0) * sh.cols + Math.max(0, i)]; };

// ---------- primitives ----------
export const BOAT_SCALE = 1.5; // Lead: Art 2026-12-10: ships and sloops at 1.5x, like the Sky Islands jets
function blit(sp, dx, dy, scale = 1, solid = -1, alpha = 1) {
  const { W, H, ib } = G; dx = Math.round(dx); dy = Math.round(dy);
  const w = Math.max(1, Math.round(sp.w * scale)), h = Math.max(1, Math.round(sp.h * scale));
  for (let y = 0; y < h; y++) { const sy = dy + y; if (sy < 0 || sy >= H) continue; const ry = ((y / scale) | 0) * sp.w;
    for (let x = 0; x < w; x++) { const sx = dx + x; if (sx < 0 || sx >= W) continue; const c = sp.a[ry + ((x / scale) | 0)]; if (c === 255) continue; if (alpha < 1 && BAYER[(sy & 3) * 4 + (sx & 3)] >= alpha) continue; ib[sy * W + sx] = solid >= 0 ? solid : c; } }
}
const blitP = (sh, sp, x, y, scale = 1, solid = -1, alpha = 1) => blit(sp, x - sh.pivot[0] * scale, y - sh.pivot[1] * scale, scale, solid, alpha);
// Fort art carries a thick team-coloured ring (4-5 px). Lead: Art: swap it for a thin 2 px team ring so the fort itself shows.
// Runtime only: the copied sheet is never edited. Ring pixels = the outer band (distance from the pivot past the stone base).
function stripFortRing(sh) {
  const [px0, py0] = sh.pivot, R0 = sh.cell * 0.31;
  for (const f of sh) for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) if (Math.hypot(x + 0.5 - px0, y + 0.5 - py0) > R0) f.a[y * f.w + x] = 255;
  sh.ringR = R0 + 1.5;
}
// thin ring: full circle, or an arc that fills clockwise with progress p (capture)
function thinRing(x, y, r, c, p = 1, th = 2) {
  const { W, H, ib } = G; x = Math.round(x); y = Math.round(y);
  for (let yy = Math.floor(y - r - th); yy <= y + r + th; yy++) { if (yy < 0 || yy >= H) continue;
    for (let xx = Math.floor(x - r - th); xx <= x + r + th; xx++) { if (xx < 0 || xx >= W) continue;
      const d = Math.hypot(xx + 0.5 - x, yy + 0.5 - y); if (Math.abs(d - r) > th / 2 + 0.2) continue;
      if (p < 1) { let a = Math.atan2(xx + 0.5 - x, -(yy + 0.5 - y)); if (a < 0) a += 2 * Math.PI; if (a > p * 2 * Math.PI) continue; }
      ib[yy * W + xx] = c; } }
}
const TEAMC = (V, t) => (t < 0 ? CS : t === V.me ? SHAL : RLT);
function shadowBlit(sp, dx, dy, scale = 1) { const { W, H, ib } = G; dx = Math.round(dx); dy = Math.round(dy); const w = Math.round(sp.w * scale), h = Math.round(sp.h * scale);
  for (let y = 0; y < h; y++) { const sy = dy + y; if (sy < 0 || sy >= H) continue; const ry = ((y / scale) | 0) * sp.w; for (let x = 0; x < w; x++) { const sx = dx + x; if (sx < 0 || sx >= W) continue; if (sp.a[ry + ((x / scale) | 0)] !== 255) { const i = sy * W + sx; ib[i] = SHADE[ib[i]]; } } } }
function px(x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < G.W && y < G.H) G.ib[y * G.W + x] = c; }
function dotRing(x, y, r, c, n = 24, phase = 0) { for (let i = 0; i < n; i++) { if (i & 1) continue; const a = i / n * 6.283 + phase; px(x + Math.cos(a) * r, y + Math.sin(a) * r, c); px(x + Math.cos(a) * r + 1, y + Math.sin(a) * r, c); } }

// ---------- view ----------
// V: { me, flip, camx, camy, shake, now, fx: [], flashes: [] }
const row3 = (V, owner) => (owner < 0 ? 0 : owner === V.me ? 1 : 2);
const tk = (V, t) => (t === V.me ? 'blue' : 'red');
const flashOn = (V, x, y) => V.flashes.some((f) => V.now - f.at < 90 && Math.abs(f.x - x) < 18 && Math.abs(f.y - y) < 18);
export function toScreen(V, x, y) { const s = V.flip ? -1 : 1; return [G.W / 2 + s * (x - V.camx) + V.sx, G.H / 2 + s * (y - V.camy) + V.sy]; }
export function toWorld(V, bx, by) { const s = V.flip ? -1 : 1; return [V.camx + s * (bx - G.W / 2 - V.sx), V.camy + s * (by - G.H / 2 - V.sy)]; }
const off = (x, y, m = 70) => x < -m || x > G.W + m || y < -m || y > G.H + m;

export function renderTop(st, V) {
  const { W, H, ib } = G, s = V.flip ? -1 : 1, tick = (V.now / 260) | 0, rot = V.flip ? Math.PI : 0;
  V.sx = V.shake ? (Math.random() - 0.5) * V.shake * 2 : 0; V.sy = V.shake ? (Math.random() - 0.5) * V.shake * 2 : 0;
  const ox = Math.floor(V.camx - s * (W / 2 + V.sx)), oy = Math.floor(V.camy - s * (H / 2 + V.sy));
  for (let y = 0; y < H; y++) { const wy = (oy + s * y) & NM, row = wy * N; let o = y * W;
    for (let x = 0; x < W; x++, o++) { const wx = (ox + s * x) & NM, i = row + wx; let c = mapC[i]; const sp = speck[i]; if (sp && ((sp + tick) & 3) !== 0) c = sp === 1 ? SHL : WHT; ib[o] = c; } }
  const P = (x, y) => toScreen(V, x, y);
  // wakes (under everything that floats)
  for (const f of V.fx) if (f.k === 'wake') { const [x, y] = P(f.x, f.y); if (off(x, y, 20)) continue; const al = Math.max(0, 0.85 * (1 - f.t / f.life)); const wh = S.wake_heading; if (wh && f.h !== undefined) { const fr = Math.min(wh.rows - 1, Math.floor(f.t / f.life * wh.rows)); blitP(wh, frameAt(wh, f.h + rot, fr), x, y, 1, -1, al); } else { const sh = S.wake, fr = Math.min(sh.length - 1, Math.floor(f.t / f.life * sh.length)); blitP(sh, sh[fr], x, y, 1, -1, al); } }
  // ports, home ports and capture rings
  const ring = (x, y, zone, team, p) => { thinRing(x, y, zone, CD, 1, 1); thinRing(x, y, zone, TEAMC(V, team), Math.max(0.02, p), 2); };
  st.ports.forEach((I, i) => { const Pt = PORTS[i], [x, y] = P(Pt.x, Pt.y); if (off(x, y)) return; const sh = S.port; blitP(sh, sh[row3(V, I.owner) * sh.cols], x, y, 1, flashOn(V, Pt.x, Pt.y) ? WHT : -1); if (I.p > 0 && I.cap >= 0) ring(x, y, Pt.zone, I.cap, I.p); });
  st.homes.forEach((Hs, t) => { const Hm = HOMES[t], [x, y] = P(Hm.x, Hm.y); if (off(x, y, 140)) return; const sh = S.port; blitP(sh, sh[row3(V, t) * sh.cols], x, y, 1.25); if (Hs.p > 0 && Hs.cap >= 0) ring(x, y, Hm.zone * 0.82, Hs.cap, Hs.p); });
  // forts: stone base fixed, cannon aims (16 frames); sunk forts go dark and smoke
  for (const f of st.forts) { const [x, y] = P(f.x, f.y); if (off(x, y)) continue; const sh = S.fort, sp = frameAt(sh, f.a + rot, row3(V, f.team));
    thinRing(x, y, sh.ringR, f.hp <= 0 ? MID : TEAMC(V, f.team), 1, 1.2);
    if (f.hp <= 0) { shadowBlit(sp, x - sh.pivot[0], y - sh.pivot[1]); shadowBlit(sp, x - sh.pivot[0], y - sh.pivot[1]); if (Math.random() < 0.1) V.fx.push({ k: 'puff', x: f.x + (Math.random() - 0.5) * 10, y: f.y, vx: 2, vy: -6, t: 0, life: 1.0 }); }
    else blitP(sh, sp, x, y, 1, flashOn(V, f.x, f.y) ? WHT : -1); }
  // treasure chest: bobs on the water with a sparkle
  if (st.chest) { const [x, y] = P(st.chest.x, st.chest.y); const bob = Math.round(Math.sin(V.now / 300) * 1.5); blitP(S.chest, S.chest[0], x, y + bob); if (((V.now / 180) | 0) % 5 === 0) px(x + 9, y - 10 + bob, WHT); }
  // sinking wrecks
  for (const w of st.wrecks) { const [x, y] = P(w.x, w.y); const sh = S[(w.big ? 'ship' : 'sloop') + '_sink_' + tk(V, w.team)], fps = sh.meta.fps || 8, n = sh.cols, hr = sh.meta.headings || sh.rows;
    let r = Math.round((w.h + rot) / (2 * Math.PI) * hr) % hr; if (r < 0) r += hr; const fr = Math.min(n - 1, Math.floor(w.t * fps)); blitP(sh, sh[r * n + fr], x, y, BOAT_SCALE); }
  // boats
  const flut = (sh, o) => (((V.now / 160) | 0) + (o.x | 0)) % (sh.meta.flutter_frames || sh.rows || 1);
  const me = st.ships[V.me];
  for (const d of st.sloops) { const [x, y] = P(d.x, d.y); if (off(x, y)) continue; const sh = S['sloop_' + tk(V, d.team)]; blitP(sh, frameAt(sh, d.h + rot, flut(sh, d)), x, y, BOAT_SCALE, flashOn(V, d.x, d.y) ? WHT : -1); }
  for (const j of st.ships) { if (!j.alive) continue; const [x, y] = P(j.x, j.y); if (off(x, y)) continue; const sh = S['ship_' + tk(V, j.team)]; blitP(sh, frameAt(sh, j.h + rot, flut(sh, j)), x, y, BOAT_SCALE, flashOn(V, j.x, j.y) ? WHT : -1); }
  // the one subtle hint on the map: a dotted red ring on an enemy your ready broadside can hit
  if (me && me.alive) { const T = V.target; if (T) { const [x, y] = P(T.x, T.y); dotRing(x, y, T.r + 6, RLT, 32, V.now / 600); } }
  // cannonballs (flaming at Cannons level 3)
  for (const b of st.balls) { if (b.delay > 0) continue; const [x, y] = P(b.x, b.y); if (off(x, y, 10)) continue; if (b.fire) blitP(S.fireshot, frameAt(S.fireshot, Math.atan2(b.vx, -b.vy) + rot), x, y); else blitP(S.cannonball, S.cannonball[0], x, y); }
  drawFx(V, P);
}
function drawFx(V, P) {
  for (const f of V.fx) {
    if (f.t < 0 || f.k === 'wake') continue; const [x, y] = P(f.x, f.y); if (off(x, y, 40)) continue;
    const seq = (sh) => sh[Math.min(sh.length - 1, Math.floor(f.t * (sh.meta.fps || 10)))];
    if (f.k === 'exp') blitP(S.explosion, seq(S.explosion), x, y, f.big ? 2 : 1);
    else if (f.k === 'smoke') blitP(S.smoke, seq(S.smoke), x, y, f.sc || 1);
    else if (f.k === 'splash') blitP(S.splash, seq(S.splash), x, y, f.sc || 1);
    else if (f.k === 'spark') px(x, y, f.t < 0.08 ? WHT : YEL);
    else if (f.k === 'puff') { const c = f.t < 0.4 ? MID : LT; px(x, y, c); px(x + 1, y, c); px(x, y + 1, c); px(x + 1, y + 1, c); }
    else if (f.k === 'chip') { px(x, y, f.c); px(x + 1, y, f.c); }
    else if (f.k === 'coin') { const ic = iconOf('gold'); blit(ic, x - ic.w / 4, y - ic.h / 4 - f.t * 22, 0.5); }
    else if (f.k === 'ring') { const r = f.t * (f.R || 90), n = 32; for (let i = 0; i < n; i++) { const a = i / n * 6.283; px(x + Math.cos(a) * r, y + Math.sin(a) * r, f.c); } }
  }
}
// Dimmed scene behind the start screen
export function renderAttract(V) {
  renderTop(V.st, V);
  const { W, H, ib } = G;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x, d = BAYER[(y & 3) * 4 + (x & 3)]; if (d < 0.6) ib[i] = SHADE[ib[i]]; }
}
