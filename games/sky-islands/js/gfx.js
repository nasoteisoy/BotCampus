// Sky Islands drawing: palette pixel buffer (from the Pixel Flight demo), world map, sprites, top-down / chase / cockpit views.
import { HOMES, MINES, PLAY, ZONE_R, ALT } from './rules.js';
export const PALHEX = ['#0f1020', '#2a2c36', '#464956', '#7a7e8c', '#f07a1e', '#ffd23c', '#163a7a', '#1d4f9e', '#2563bf', '#2f7fd6', '#4aa3e6', '#84cdf0', '#ffffff', '#c8dcf0', '#8fa8c8', '#ead8a0', '#bfa46c', '#86cc4c', '#55a83c', '#2f7c36', '#1d5730', '#5cff7a', '#b5683a', '#b8e0f8', '#6b1426', '#b3202a', '#e03c32', '#ff8a70'];
const [INK, DK, MID, LT, ORG, YEL, DSH, DEEP, SEA, SEAM, SHAL, SHL, WHT, CS, CD, SAND, SDK, GL, GR, GD, FOR, HUD, BRN, SKY, RDK, RMID, RLT, RHI] = PALHEX.map((_, i) => i);
export const COL = { INK, DK, MID, LT, ORG, YEL, WHT, SHL, RLT, RHI, SHAL, CS, HUD, SKY };
const NP = PALHEX.length;
export const PAL32 = new Uint32Array(PALHEX.map((h) => { const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16); return (255 << 24 | b << 16 | g << 8 | r) >>> 0; }));
const SHADE = new Uint8Array(NP).map((_, i) => i);
[[SEA, DSH], [DEEP, DSH], [SEAM, DEEP], [SHAL, SEAM], [SHL, SHAL], [WHT, CS], [CS, CD], [SAND, SDK], [SDK, MID], [GL, GR], [GR, GD], [GD, FOR], [FOR, INK], [LT, MID], [MID, DK], [CD, MID], [SKY, SHL], [RHI, RLT], [RLT, RMID], [RMID, RDK], [RDK, INK], [YEL, ORG], [ORG, BRN], [BRN, DK], [DSH, INK], [DK, INK], [HUD, GR], [ORG, BRN]].forEach(([a, b]) => { SHADE[a] = b; });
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
// screen px (css) <-> buffer px
export const cssToBuf = (x, y) => { const r = G.cv.getBoundingClientRect(); return [(x - r.left) / r.width * G.W, (y - r.top) / r.height * G.H]; };

// ---------- world map ----------
const N = 1024, NM = N - 1; const mapC = new Uint8Array(N * N), speck = new Uint8Array(N * N), mapLo = new Uint8Array(N * N / 16);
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
  const isl = [...HOMES.map((h) => ({ x: h.x, y: h.y, r: h.r + 18, flat: 62 })), ...MINES.map((m) => ({ x: m.x, y: m.y, r: m.r + 6, flat: 30 }))];
  const deco = [[260, 520, 16], [766, 520, 16], [420, 610, 10], [604, 414, 10], [250, 880, 20], [774, 150, 20], [240, 150, 14], [784, 880, 14]];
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
      else { c = SEA; if (f3[i] > 0.58 && w > 40) c = DEEP; if (f3[i] > 0.66 && w > 60) c = DEEP; }
      if (w > 12 && hash(x + 7, y * 3) < 0.008) { const v = 1 + (hash(x, y + 9) * 3 | 0); speck[i] = v; speck[y * N + ((x + 1) & NM)] = v; }
      lvl[i] = -1;
    } else {
      const L = Math.min(5, Math.floor(best / 9)); lvl[i] = L;
      if (best < 3) c = SAND; else c = (L & 1) ? GL : GR;
      if (L >= 1 && f2[i] > 0.56 && !(bi.flat && dIn < bi.flat)) { const r = hash(x >> 1, y >> 1); c = r < 0.45 ? FOR : (r < 0.8 ? GD : GR); }
      if (bi.flat && dIn < bi.flat * 0.62) { c = hash(x >> 1, y >> 1) < 0.12 ? GL : GR; lvl[i] = 9; }
    }
    // outside the play area the sea gets darker so the edge is easy to see
    if (x < PLAY.x0 - 26 || x > PLAY.x1 + 26 || y < PLAY.y0 - 26 || y > PLAY.y1 + 26) { const v = BAYER[(y & 3) * 4 + (x & 3)]; const ex = Math.max(PLAY.x0 - 26 - x, x - PLAY.x1 - 26, PLAY.y0 - 26 - y, y - PLAY.y1 - 26); if (ex > v * 24) c = SHADE[c]; if (ex > 30 + v * 30) c = SHADE[c]; }
    mapC[i] = c;
  }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, L = lvl[i]; if (L < 1 || L === 9) continue; const b = lvl[((y + 1) & NM) * N + x], r = lvl[y * N + ((x + 1) & NM)]; if ((b < L || r < L) && b !== 9 && r !== 9 && mapC[i] !== FOR) mapC[i] = GD; }
  const cnt = new Uint8Array(NP); for (let by = 0; by < N / 4; by++) for (let bx = 0; bx < N / 4; bx++) { cnt.fill(0); let best = 0, bc = SEA; for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 4; xx++) { const c = mapC[(by * 4 + yy) * N + bx * 4 + xx]; if (++cnt[c] > best) { best = cnt[c]; bc = c; } } mapLo[by * (N / 4) + bx] = bc; }
  for (let k = 0; k < 40; k++) clouds.push({ x: PLAY.x0 + rnd() * (PLAY.x1 - PLAY.x0), y: PLAY.y0 + rnd() * (PLAY.y1 - PLAY.y0), alt: 110 + rnd() * 60, t: 0 });
}
const clouds = [];

// ---------- sprites ----------
const nearest = new Map();
function palIndex(r, g, b) { const k = r << 16 | g << 8 | b; let v = nearest.get(k); if (v !== undefined) return v; let bd = 1e9; for (let i = 0; i < NP; i++) { const p = PAL32[i], dr = (p & 255) - r, dg = (p >> 8 & 255) - g, db = (p >> 16 & 255) - b, d = dr * dr + dg * dg + db * db; if (d < bd) { bd = d; v = i; } } nearest.set(k, v); return v; }
function loadIdx(src) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, im.width, im.height).data, a = new Uint8Array(im.width * im.height); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3] < 128 ? 255 : palIndex(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]); res({ w: im.width, h: im.height, a }); }; im.onerror = rej; im.src = src; });
}
function sub(sp, x0, y0, w, h) { const a = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = sp.a[(y0 + y) * sp.w + x0 + x]; return { w, h, a }; }
function grid(sp, cell, cols, rows, ch = cell) { const out = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out.push(sub(sp, c * cell, r * ch, cell, ch)); return out; }
// Art note: blue jets and drones get a 1px white outline so they read over the water.
function outline(sp) { const { w, h, a } = sp, o = new Uint8Array(a); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (a[y * w + x] !== 255) continue; const n = (x > 0 && a[y * w + x - 1] !== 255) || (x < w - 1 && a[y * w + x + 1] !== 255) || (y > 0 && a[(y - 1) * w + x] !== 255) || (y < h - 1 && a[(y + 1) * w + x] !== 255); if (n) o[y * w + x] = WHT; } return { w, h, a: o }; }
function remap(sp, map) { return { w: sp.w, h: sp.h, a: sp.a.map((c) => (c in map ? map[c] : c)) }; }
export const S = {}; export let FMETA = null;
export async function loadArt() {
  const L = (f) => loadIdx('art/' + f + '.png');
  const [jb, jr, db, dr, tw, mn, tu, bu, mi, ex, ring, track, coin, icons, badges, rear, cl, dash, canopy, fm] = await Promise.all(['jet_blue_sheet', 'jet_red_sheet', 'drone_blue_sheet', 'drone_red_sheet', 'tower_sheet', 'goldmine_sheet', 'turret_sheet', 'bullet_sheet', 'missile_sheet', 'explosion_sheet', 'capture_ring_sheet', 'capture_ring_track', 'coin_sheet', 'ui_icons_sheet', 'ui_badges_sheet'].map(L)
    .concat([loadIdx('flight/jet_rear_sheet.png'), loadIdx('flight/cloud_sheet.png'), loadIdx('flight/dash.png'), loadIdx('art/canopy_frame.png'), fetch('flight/assets.json').then((r) => r.json())]));
  FMETA = fm;
  S.jet = { b: grid(jb, 28, 32, 9).map(outline), r: grid(jr, 28, 32, 9) }; // index bank*32 + angle
  S.drone = { b: grid(db, 18, 32, 1).map(outline), r: grid(dr, 18, 32, 1) };
  S.tower = grid(tw, 64, 3, 3); S.mine = grid(mn, 48, 1, 3); S.turret = grid(tu, 32, 16, 3);
  S.bullet = grid(bu, 10, 32, 2); S.missile = grid(mi, 16, 32, 2); S.exp = grid(ex, 32, 8, 1);
  S.ring = grid(ring, 64, 8, 3); S.track = track; S.coin = grid(coin, 14, 6, 1); S.icons = grid(icons, 24, 6, 2); S.badges = grid(badges, 24, 3, 1);
  // Art Director: the Missiles upgrade icon read as a sword -> missile_sheet heading 0 (blue row) in the same round badge. The badge is
  // upscaled 2x (24 -> 48) so the missile can be drawn at 2x (16 -> 32) and still fit whole inside the ring.
  S.icons = S.icons.slice();
  for (const [slot, grey] of [[3, false], [6 + 3, true]]) {
    const src = S.icons[slot], D = 48, a = new Uint8Array(D * D);
    for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) a[y * D + x] = src.a[(y >> 1) * 24 + (x >> 1)];
    for (let y = 0; y < D; y++) for (let x = 0; x < D; x++) { const i = y * D + x; if (a[i] !== 255 && Math.hypot(x - 23.5, y - 23.5) < 19.5) a[i] = DK; } // wipe the old glyph
    const m = S.missile[0];
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      let c = m.a[(y >> 1) * 16 + (x >> 1)]; if (c === 255) continue;
      if (grey && c !== INK) c = c === YEL || c === ORG ? MID : LT;
      a[(y + 8) * D + x + 8] = c;
    }
    S.icons[slot] = { w: D, h: D, a };
  }
  const rc = fm.jet_rear.cell, rr = grid(rear, rc, 32, 1);
  S.rear = { b: rr.map((f) => remap(f, { [DK]: SEAM, [MID]: SHAL, [LT]: CS, [ORG]: YEL })), r: rr.map((f) => remap(f, { [DK]: RMID, [MID]: RLT, [LT]: RHI, [ORG]: YEL })) };
  S.clouds = fm.clouds.map((r) => sub(cl, r[0], r[1], r[2], r[3])); S.dash = dash; S.canopy = canopy;
}
// sprite -> image URL (for HUD buttons and tap cards)
export function spriteURL(sp, scale = 2, pad = 0) { const c = document.createElement('canvas'); c.width = (sp.w + pad * 2) * scale; c.height = (sp.h + pad * 2) * scale; const g = c.getContext('2d'); const id = g.createImageData(c.width, c.height), u = new Uint32Array(id.data.buffer);
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) { const sx = Math.floor(x / scale) - pad, sy = Math.floor(y / scale) - pad; if (sx < 0 || sy < 0 || sx >= sp.w || sy >= sp.h) continue; const v = sp.a[sy * sp.w + sx]; if (v !== 255) u[y * c.width + x] = PAL32[v]; }
  g.putImageData(id, 0, 0); return c.toDataURL(); }

// ---------- primitives ----------
function blit(sp, dx, dy, scale = 1, solid = -1, fog = 0) {
  const { W, H, ib } = G; dx = Math.round(dx); dy = Math.round(dy);
  const w = Math.max(1, Math.round(sp.w * scale)), h = Math.max(1, Math.round(sp.h * scale));
  for (let y = 0; y < h; y++) { const sy = dy + y; if (sy < 0 || sy >= H) continue; const ry = ((y / scale) | 0) * sp.w;
    for (let x = 0; x < w; x++) { const sx = dx + x; if (sx < 0 || sx >= W) continue; const c = sp.a[ry + ((x / scale) | 0)]; if (c === 255) continue; ib[sy * W + sx] = solid >= 0 ? solid : (fog ? fogC(c, fog, sx, sy) : c); } }
}
// draw a sprite stretched to the full screen width, from y=0 down to yBottom (nearest-neighbour, pixel look kept)
function blitStretch(sp, yBottom) {
  const { W, H, ib } = G; const sx0 = W / sp.w, sy0 = Math.max(1, yBottom) / sp.h;
  for (let y = 0; y < Math.min(H, yBottom); y++) { const ry = Math.min(sp.h - 1, Math.floor(y / sy0)) * sp.w;
    for (let x = 0; x < W; x++) { const c = sp.a[ry + Math.min(sp.w - 1, Math.floor(x / sx0))]; if (c === 255) continue; ib[y * W + x] = c; } }
}
function shadowBlit(sp, dx, dy, scale = 1) { const { W, H, ib } = G; dx = Math.round(dx); dy = Math.round(dy); const w = Math.round(sp.w * scale), h = Math.round(sp.h * scale);
  for (let y = 0; y < h; y++) { const sy = dy + y; if (sy < 0 || sy >= H) continue; const ry = ((y / scale) | 0) * sp.w; for (let x = 0; x < w; x++) { const sx = dx + x; if (sx < 0 || sx >= W) continue; if (sp.a[ry + ((x / scale) | 0)] !== 255) { const i = sy * W + sx; ib[i] = SHADE[ib[i]]; } } } }
function fogC(c, f, x, y) { const v = f * 2 + BAYER[(y & 3) * 4 + (x & 3)] - 0.5; return v < 1 ? c : (v < 2 ? SHL : SKY); }
function px(x, y, c) { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < G.W && y < G.H) G.ib[y * G.W + x] = c; }
function line(x0, y0, x1, y1, c, dash = 0) { x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0; const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1; let e = dx + dy, n = 0;
  for (let k = 0; k < 2000; k++) { if (!dash || ((n++ >> 1) & 1) === 0) px(x0, y0, c); if (x0 === x1 && y0 === y1) break; const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; } } }
const fr32 = (h) => { let a = Math.round(h / (2 * Math.PI) * 32) % 32; if (a < 0) a += 32; return a; };
const fr16 = (h) => { let a = Math.round(h / (2 * Math.PI) * 16) % 16; if (a < 0) a += 16; return a; };
export const JET_SCALE = 1.5; // Art Director: top-down jets at 1.5x (rules hit radius 10 -> 15)
const bankK = (b) => Math.max(-3, Math.min(3, Math.round(b * 0.7 / (Math.PI / 8)))); // turn -1..1 -> bank frames -2..2 so planes stay readable
export const DIG = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001010010010', '111101111101111', '111101111001111'];
function num(n, x, y, c) { const s = String(Math.max(0, Math.round(n))); for (let k = 0; k < s.length; k++) { const g = DIG[s.charCodeAt(k) - 48]; for (let j = 0; j < 15; j++) if (g[j] === '1') px(x + k * 4 + j % 3, y + (j / 3 | 0), c); } }

// ---------- view state ----------
// V: { me, flip, camx, camy, shake, now, fx: [], flashes: [] }
export function teamKey(V, t) { return t === V.me ? 'b' : 'r'; }
const row3 = (V, owner) => (owner < 0 ? 0 : owner === V.me ? 1 : 2);
const flashOn = (V, x, y) => V.flashes.some((f) => V.now - f.at < 90 && Math.abs(f.x - x) < 16 && Math.abs(f.y - y) < 16);
export function toScreen(V, x, y) { const s = V.flip ? -1 : 1; return [G.W / 2 + s * (x - V.camx) + V.sx, G.H / 2 + s * (y - V.camy) + V.sy]; }
export function toWorld(V, bx, by) { const s = V.flip ? -1 : 1; return [V.camx + s * (bx - G.W / 2 - V.sx), V.camy + s * (by - G.H / 2 - V.sy)]; }

export function renderTop(st, V) {
  const { W, H, ib } = G, s = V.flip ? -1 : 1, tick = (V.now / 260) | 0;
  V.sx = V.shake ? (Math.random() - 0.5) * V.shake * 2 : 0; V.sy = V.shake ? (Math.random() - 0.5) * V.shake * 2 : 0;
  const ox = Math.floor(V.camx - s * (W / 2 + V.sx)), oy = Math.floor(V.camy - s * (H / 2 + V.sy));
  for (let y = 0; y < H; y++) { const wy = (oy + s * y) & NM, row = wy * N; let o = y * W;
    for (let x = 0; x < W; x++, o++) { const wx = (ox + s * x) & NM, i = row + wx; let c = mapC[i]; const sp = speck[i]; if (sp && ((sp + tick) & 3) !== 0) c = sp === 1 ? SHL : WHT; ib[o] = c; } }
  const P = (x, y) => toScreen(V, x, y);
  // islands: gold mines and capture rings
  st.islands.forEach((I, i) => {
    const M = MINES[i], [x, y] = P(M.x, M.y), sp = S.mine[row3(V, I.owner)];
    if (x < -70 || x > W + 70 || y < -70 || y > H + 70) return;
    blit(sp, x - 24, y - 26);
    if (I.p > 0 && I.cap >= 0) { blit(S.track, x - 64, y - 64, 2); blit(S.ring[(I.cap === V.me ? 1 : 2) * 8 + Math.min(7, Math.floor(I.p * 8))], x - 64, y - 64, 2); }
  });
  // homes: towers and turrets
  for (const tw of st.towers) { const [x, y] = P(tw.x, tw.y); const k = tw.hp <= 0 ? 2 : tw.hp < 300 ? 1 : 0; blit(S.tower[row3(V, tw.team) * 3 + k], x - 32, y - 36, 1, flashOn(V, tw.x, tw.y) && tw.hp > 0 ? WHT : -1); }
  for (const tu of st.turrets) { const [x, y] = P(tu.x, tu.y), sp = S.turret[row3(V, tu.team) * 16 + fr16(tu.a + (V.flip ? Math.PI : 0))];
    if (tu.hp <= 0) { shadowBlit(sp, x - 16, y - 16); shadowBlit(sp, x - 16, y - 16); if (Math.random() < 0.08) V.fx.push({ k: 'smoke', x: tu.x + (Math.random() - 0.5) * 8, y: tu.y, vx: 3, vy: -8, t: 0, life: 1.2 }); }
    else blit(sp, x - 16, y - 16, 1, flashOn(V, tu.x, tu.y) ? WHT : -1); }
  // shadows of planes
  const air = [];
  for (const j of st.jets) if (j.alive) air.push({ o: j, sp: S.jet[teamKey(V, j.team)][(bankK(j.bank) + 4) * 32 + fr32(j.h + (V.flip ? Math.PI : 0))], half: 14 * JET_SCALE, sc: JET_SCALE, jet: 1 });
  for (const d of st.drones) air.push({ o: d, sp: S.drone[teamKey(V, d.team)][fr32(d.h + (V.flip ? Math.PI : 0))], half: 9, sc: 1 });
  for (const a of air) { const [x, y] = P(a.o.x + 10 * a.sc, a.o.y + 8 * a.sc); shadowBlit(a.sp, x - a.half, y - a.half, a.sc); }
  // contrails
  for (const tr of V.trails) { let p0 = null; for (let k = tr.pts.length - 1; k >= 0; k--) { const t = tr.pts[k], p = P(t[0], t[1]); if (p0 && k < tr.pts.length - 2) line(p0[0], p0[1], p[0], p[1], k < tr.pts.length * 0.45 ? CS : WHT, k < tr.pts.length * 0.3 ? 1 : 0); p0 = p; } }
  // bullets and missiles
  for (const b of st.bullets) { const [x, y] = P(b.x, b.y); if (x < -8 || y < -8 || x > W + 8 || y > H + 8) continue; blit(S.bullet[(b.team === V.me ? 0 : 1) * 32 + fr32(Math.atan2(b.vx, -b.vy) + (V.flip ? Math.PI : 0))], x - 5, y - 5); }
  for (const m of st.missiles) { const [x, y] = P(m.x, m.y); blit(S.missile[(m.team === V.me ? 0 : 1) * 32 + fr32(m.h + (V.flip ? Math.PI : 0))], x - 8, y - 8); }
  // planes
  for (const a of air) { const [x, y] = P(a.o.x, a.o.y); if (a.jet && a.o.boost > 0.05) flame(x, y, a.o.h + (V.flip ? Math.PI : 0), a.o.boost, a.sc); blit(a.sp, x - a.half, y - a.half, a.sc, flashOn(V, a.o.x, a.o.y) ? WHT : -1); }
  drawFx(V, P, 1);
}
function flame(jx, jy, h, boost, sc = 1) { const fx = -Math.sin(h), fy = Math.cos(h), rx = Math.cos(h), ry = Math.sin(h); const len = 2 + boost * (8 + Math.random() * 6);
  for (const side of [-1.8, 1.8]) { const bx = jx + fx * 10 * sc + rx * side * sc, by = jy + fy * 10 * sc + ry * side * sc; for (let j = 0; j < len; j++) { const c = j < len * 0.35 ? YEL : (j > len * 0.8 && Math.random() < 0.5 ? WHT : ORG); px(bx + fx * j, by + fy * j, c); } } }
function drawFx(V, P, sc) {
  for (const f of V.fx) {
    const p = P(f.x, f.y); if (!p) continue; const [x, y] = p, k = sc * (p[2] || 1);
    if (f.t < 0) continue;
    if (f.k === 'exp') { const fr = Math.min(7, Math.floor(f.t * 14)); const z = (f.big ? 2 : 1) * k; blit(S.exp[fr], x - 16 * z, y - 16 * z, z); }
    else if (f.k === 'spark') px(x, y, f.t < 0.08 ? WHT : YEL);
    else if (f.k === 'smoke') { const c = f.t < 0.4 ? MID : LT; px(x, y, c); px(x + 1, y, c); px(x, y + 1, c); px(x + 1, y + 1, c); }
    else if (f.k === 'coin') { const fr = Math.floor(f.t * 10) % 6; blit(S.coin[fr], x - 7, y - 7 - f.t * 18); }
    else if (f.k === 'ring') { const r = f.t * 90, n = 28; for (let i = 0; i < n; i++) { const a = i / n * 6.283; px(x + Math.cos(a) * r, y + Math.sin(a) * r, f.c); } }
  }
}

// ---------- chase + cockpit (from the Pixel Flight demo) ----------
let C = {};
function setCam(x, y, z, h, pitch, roll) { const { W, H } = G; C = { x, y, z, h, fhx: Math.sin(h), fhy: -Math.cos(h), rx: Math.cos(h), ry: Math.sin(h), cp: Math.cos(pitch), sp: Math.sin(pitch), cr: Math.cos(roll), sr: Math.sin(roll), f: Math.max(W, H * 0.75) * 0.8, cx: W / 2, cy: H * 0.5 }; }
function renderMode7(now, cyOff) {
  const { W, H, ib } = G, { x, y, z, fhx, fhy, rx, ry, cp, sp, cr, sr, f } = C, cxs = C.cx, cys = C.cy + cyOff, curv = 0.32 / f, tick = (now / 260) | 0;
  for (let sy = 0; sy < H; sy++) { let o = sy * W; const dyy = sy - cys, bo = (sy & 3) * 4;
    for (let sx = 0; sx < W; sx++, o++) { const dxx = sx - cxs, u = dxx * cr + dyy * sr, v = -dxx * sr + dyy * cr; const rz = f * sp - v * cp - curv * u * u, hz = f * cp + v * sp;
      if (rz >= -0.5) { const e = rz / f, t = e * 2.2 + BAYER[bo + (sx & 3)] * 0.5; ib[o] = t < 0.25 ? SKY : (t < 0.7 ? SHL : SHAL); continue; }
      const tt = z / -rz, gx = x + (fhx * hz + rx * u) * tt, gy = y + (fhy * hz + ry * u) * tt, dist = Math.abs(hz) * tt, wx = gx | 0, wy = gy | 0; let c;
      if (dist > 260) c = mapLo[(((wy >> 2) & 255) << 8) | ((wx >> 2) & 255)]; else { const i = ((wy & NM) << 10) | (wx & NM); c = mapC[i]; const s = speck[i]; if (s && dist < 140 && ((s + tick) & 3) !== 0) c = s === 1 ? SHL : WHT; }
      const fg = (dist - 380) / 900; if (fg > 0) { const vv = Math.min(1, fg) * 2 + BAYER[bo + (sx & 3)] - 0.5; if (vv >= 1) c = vv < 2 ? SHL : SKY; }
      ib[o] = c; } }
}
function project(px3, py3, pz3, cyOff) { const dx = px3 - C.x, dy = py3 - C.y, dz = pz3 - C.z; const fwdH = dx * C.fhx + dy * C.fhy, rt = dx * C.rx + dy * C.ry, depth = fwdH * C.cp + dz * C.sp, up = -fwdH * C.sp + dz * C.cp; if (depth < 2) return null;
  const u = rt * C.f / depth, v = -up * C.f / depth; return [C.cx + u * C.cr - v * C.sr, C.cy + cyOff + u * C.sr + v * C.cr, C.f / depth]; }
// flattened ellipse of shaded ground under a building (3D views), dithered edge for a soft pixel look
function groundShadow(cx, cy, rx, ry) {
  const { W, H, ib } = G; rx = Math.max(2, rx); ry = Math.max(1, ry);
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) { if (y < 0 || y >= H) continue;
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) { if (x < 0 || x >= W) continue;
      const q = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2; if (q > 1) continue;
      const i = y * W + x; if (q < 0.55 || BAYER[(y & 3) * 4 + (x & 3)] < 0.7) ib[i] = SHADE[ib[i]]; } }
}
function drawWorld3D(st, V, cyOff, skipMe) {
  const items = [];
  const add = (x, y, z, sp, k, solid = -1, ay = 0.5, ground = false) => { const p = project(x, y, z, cyOff); if (!p || p[2] < 0.04) return; items.push({ p, sp, k: Math.min(4, p[2] * k), solid, ay, d: 1 / p[2], ground }); };
  st.islands.forEach((I, i) => add(MINES[i].x, MINES[i].y, 0, S.mine[row3(V, I.owner)], 1.0, -1, 0.8));
  for (const tw of st.towers) add(tw.x, tw.y, 0, S.tower[row3(V, tw.team) * 3 + (tw.hp <= 0 ? 2 : tw.hp < 300 ? 1 : 0)], 0.62, -1, 0.9, true);
  for (const tu of st.turrets) if (tu.hp > 0) add(tu.x, tu.y, 0, S.turret[row3(V, tu.team) * 16 + fr16(tu.a - C.h)], 0.62, -1, 0.85, true);
  for (const j of st.jets) if (j.alive && !(skipMe && j.team === V.me)) add(j.x, j.y, ALT, S.jet[teamKey(V, j.team)][4 * 32 + fr32(j.h - C.h)], 1.4, flashOn(V, j.x, j.y) ? WHT : -1);
  for (const d of st.drones) add(d.x, d.y, ALT - 6, S.drone[teamKey(V, d.team)][fr32(d.h - C.h)], 1.4);
  for (const c of clouds) add(c.x, c.y, c.alt, S.clouds[c.t % S.clouds.length], 1.2, -1, 0.8);
  items.sort((a, b) => b.d - a.d);
  for (const it of items) { const { p, sp, k } = it; const w = sp.w * k, h = sp.h * k; if (p[0] + w < 0 || p[0] - w > G.W || p[1] + h < 0 || p[1] - h > G.H) continue;
    if (it.ground) groundShadow(p[0] + w * 0.12, p[1] + h * (1 - it.ay) - h * 0.06, w * 0.42, h * 0.13); // contact shadow so it sits on the ground
    blit(sp, p[0] - w / 2, p[1] - h * it.ay, k, it.solid, Math.max(0, (it.d - 380) / 900)); }
  for (const b of st.bullets) { const p = project(b.x, b.y, ALT, cyOff), q = project(b.x - b.vx * 0.03, b.y - b.vy * 0.03, ALT, cyOff); if (p && q) line(p[0], p[1], q[0], q[1], b.team === V.me ? YEL : RHI); }
  for (const m of st.missiles) { const p = project(m.x, m.y, ALT, cyOff); if (p) { px(p[0], p[1], WHT); px(p[0] + 1, p[1], ORG); } }
  drawFx(V, (x, y) => project(x, y, ALT, cyOff), 1);
}
export function renderChase(st, V, j) {
  const back = 46, up = 13; setCam(j.x - Math.sin(j.h) * back, j.y + Math.cos(j.h) * back, ALT + up, j.h, -0.16, j.turn * 0.18);
  const cyOff = -G.H * 0.06; renderMode7(V.now, cyOff); drawWorld3D(st, V, cyOff, true);
  const jp = project(j.x, j.y, ALT, cyOff);
  if (jp) { const r = j.bank - j.turn * 0.18, fr = S.rear[teamKey(V, j.team)][fr32(r)], sc = Math.max(1, Math.round(G.W / 260)); blit(fr, jp[0] - fr.w * sc / 2, jp[1] - fr.h * sc / 2, sc, flashOn(V, j.x, j.y) ? WHT : -1); }
}
export function renderCockpit(st, V, j) {
  const D = FMETA.dash, { W, H } = G, dashY = H - D.h - V.bottomPad; setCam(j.x, j.y, ALT, j.h, -0.06, -j.bank * 0.8); const cyOff = -(D.h * 0.45) - V.bottomPad * 0.5;
  renderMode7(V.now, cyOff); drawWorld3D(st, V, cyOff, true);
  // pixel-art canopy frame (art/canopy_frame.png, same palette and metal style as the dash): top bow with lights, side pillars, corner struts.
  // It is stretched from the top of the screen down to the top of the dash so the struts meet the dash.
  const cxh = W / 2, cyh = C.cy + cyOff; line(cxh - 6, cyh, cxh - 2, cyh, HUD); line(cxh + 2, cyh, cxh + 6, cyh, HUD); line(cxh, cyh - 6, cxh, cyh - 2, HUD); line(cxh, cyh + 2, cxh, cyh + 6, HUD);
  const dx = Math.round(W / 2 - D.w / 2), bx = dx + D.ball[0], by = dashY + D.ball[1], R = D.ballR;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { if (x * x + y * y > R * R) continue; const v = x * Math.sin(j.bank * 0.8) + y * Math.cos(j.bank * 0.8); px(bx + x, by + y, Math.abs(v) < 0.7 ? WHT : v < 0 ? SHAL : BRN); }
  blit(S.dash, dx, dashY);
  blitStretch(S.canopy, dashY - 1); // canopy frame over the sides, meeting the dash
  for (let y = dashY + D.h; y < H; y++) for (let x = 0; x < W; x++) px(x, y, INK);
  const sl = [dx + 24, dashY + 29, dx + 70, dashY + 70], scx = (sl[0] + sl[2]) / 2, scy = (sl[1] + sl[3]) / 2, ang = V.now / 700; line(scx, scy, scx + Math.cos(ang) * 18, scy + Math.sin(ang) * 18, HUD);
  const sr2 = [dx + 250, dashY + 30, dx + 293, dashY + 68]; for (let y = sr2[1]; y < sr2[3]; y++) for (let x = sr2[0]; x < sr2[2]; x++) px(x, y, y % 3 === 0 ? FOR : INK);
  num(j.speed * 6, sr2[0] + 3, sr2[1] + 4, HUD); num(((j.h * 180 / Math.PI) % 360 + 360) % 360, sr2[0] + 3, sr2[1] + 14, HUD);
}

// Dimmed top-down scene behind the start screen: same renderer, then darkened with a palette shade pass plus dither.
export function renderAttract(V) {
  renderTop(V.st, V);
  const { W, H, ib } = G;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, d = BAYER[(y & 3) * 4 + (x & 3)];
    if (d < 0.7) ib[i] = SHADE[ib[i]];
  }
}
