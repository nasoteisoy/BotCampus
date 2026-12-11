// Island Defense renderer: pixel art from art/ (copied in by tools/sync_art.sh from Lead: Art's set), frame sizes read
// from art/assets.json at runtime so the art can be re-run in place. Ground is pre-drawn once per water frame.
import * as R from './rules.js';
export const A = { meta: null, img: {}, white: {}, ice: {} };
const T = R.TILE, M = 8; // ground margin in tiles (water drawn around the island for wide or tall screens)
export async function loadArt() {
  A.meta = await (await fetch('art/assets.json', { cache: 'no-cache' })).json();
  const names = Object.keys(A.meta.assets).filter((n) => n.endsWith('.png') && n !== 'contact_sheet.png');
  await Promise.all(names.map((n) => new Promise((res) => { const im = new Image(); im.onload = () => { A.img[n] = im; res(); }; im.onerror = () => res(); im.src = 'art/' + n; })));
  for (const n of ['raider_small_walk.png', 'raider_fast_walk.png', 'raider_brute_walk.png']) { A.white[n] = tint(A.img[n], '#ffffff'); A.ice[n] = tint(A.img[n], '#84cdf0'); }
  buildGround();
}
function tint(im, col) { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); return c; }
export const info = (n) => A.meta.assets[n];
export function cellOf(n) { const c = info(n).cell; return Array.isArray(c) ? c : [c, c]; }
export const rowIx = (n, row) => { const r = info(n).rows; return Array.isArray(r) ? Math.max(0, r.indexOf(row)) : 0; };
// draw cell (col,row) of sheet n with its pivot at world (x,y)
export function spr(g, n, col, row, x, y, o = {}) {
  const im = o.src || A.img[n]; if (!im) return; const [w, h] = cellOf(n); const pv = o.pivot || info(n).pivot || [w / 2, h / 2];
  const s = o.scale || 1; g.drawImage(im, col * w, row * h, w, h, Math.round(x - pv[0] * s), Math.round(y - pv[1] * s), w * s, h * s);
}
// sprite cell → data URL for HUD buttons and tap cards (cached)
const urlCache = new Map();
export function spriteURL(n, col, row, scale = 2, o = {}) {
  const key = [n, col, row, scale, o.white ? 1 : 0, o.disabled ? 1 : 0].join(':'); if (urlCache.has(key)) return urlCache.get(key);
  const [w, h] = cellOf(n); const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale; const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  const im = A.img[o.disabled ? n.replace('.png', '_disabled.png') : n] || A.img[n]; if (im) g.drawImage(im, col * w, row * h, w, h, 0, 0, w * scale, h * scale);
  const u = c.toDataURL(); urlCache.set(key, u); return u;
}
export function tileURL(name, scale = 3) { const tl = info('tiles.png').tiles[name] || [0, 0]; return spriteURL('tiles.png', tl[0], tl[1], scale); }

// ---- ground (two water frames) ----
export const GROUND = { canvases: [], ox: -M * T, oy: -M * T };
const hash = (c, r) => { let h = (c * 374761393 + r * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return (h ^ (h >>> 16)) >>> 0; };
function buildGround() {
  const tiles = info('tiles.png').tiles, im = A.img['tiles.png'];
  GROUND.canvases = [0, 1].map((f) => {
    const c = document.createElement('canvas'); c.width = (R.COLS + 2 * M) * T; c.height = (R.ROWS + 2 * M) * T; const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    for (let r = -M; r < R.ROWS + M; r++) for (let cc = -M; cc < R.COLS + M; cc++) {
      let n = R.tileName(cc, r);
      if (n.startsWith('water')) n = n + ((f + hash(cc, r)) % 2);
      const tl = tiles[n] || tiles.grass_a; g.drawImage(im, tl[0] * T, tl[1] * T, T, T, (cc + M) * T, (r + M) * T, T, T);
    }
    return c;
  });
}

// ---- scene ----
const HEAD = { archer: 'tower_archer_full.png', cannon: 'tower_cannon_full.png', frost: 'tower_frost.png', catapult: 'tower_catapult_full.png' };
const WALK = { small: 'raider_small_walk.png', fast: 'raider_fast_walk.png', brute: 'raider_brute_walk.png' };
const DEATH = { small: 'raider_small_death.png', fast: 'raider_fast_death.png', brute: 'raider_brute_death.png' };
const SHOT = { arrow: 'proj_arrow.png', ball: 'proj_cannonball.png', ice: 'proj_frost_bolt.png', rock: 'proj_rock.png' };
const FXROW = { arrow: 'arrow_hit', ball: 'cannon_hit', ice: 'frost_hit', rock: 'rock_hit', dust: 'rock_hit' };
export function towerSprite(t) { const n = HEAD[t.k]; const aim = info(n).aims ? (t.aim ?? 4) : t.lv - 1; const row = info(n).aims ? t.lv - 1 : 0; return { n, col: aim, row }; }
export function walkFrame(k, dir, now, id = 0) { const n = WALK[k], I = info(n); return { n, col: Math.floor(now * I.fps + id * 0.37) % I.frames, row: rowIx(n, dir) }; }
export const hallState = (st) => { const f = st.lives / st.maxLives; return f > 0.6 ? 0 : f > 0.3 ? 1 : 2; };
// clouds: fractions of the open view (play area between the top bar and the tower bar), kept fully inside it
const CLOUDS = [[0.02, 0.05, 0], [0.80, 0.01, 3], [0.0, 0.62, 1], [0.82, 0.80, 4], [0.30, 0.93, 5]];
export const UNIT = 1.5; // raiders and boats drawn 1.5x (Lead: Art review)

export function render(g, V, st) {
  const now = V.now, s = V.s;
  g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.fillStyle = '#163a7a'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  const k = s * V.dpr, sx = V.shakeX || 0, sy = V.shakeY || 0;
  g.setTransform(k, 0, 0, k, Math.round((V.ox + sx) * V.dpr), Math.round((V.oy + sy) * V.dpr)); g.imageSmoothingEnabled = false;
  const gc = GROUND.canvases[Math.floor(now / 0.7) % 2]; if (gc) g.drawImage(gc, GROUND.ox, GROUND.oy);
  // boats on the water (bob gently)
  const oars = A.img['raider_boat_oars.png'] ? 'raider_boat_oars.png' : null;
  for (const B of st.boats) { const by = B.y + Math.round(Math.sin(now * 3 + B.id) * 1.2);
    if (oars) { const I = info(oars); const fr = B.ph === 'drop' ? 0 : Math.floor(now * I.fps + B.id) % I.frames; spr(g, oars, B.h, fr, B.x, by, { scale: UNIT }); } else spr(g, 'raider_boat.png', B.h, 0, B.x, by, { scale: UNIT }); }
  // build spots while placing a tower: a faint ring on each open grass tile
  if (V.placing) { g.strokeStyle = 'rgba(132,205,240,' + (0.35 + 0.2 * Math.sin(now * 5)) + ')'; g.lineWidth = 1;
    for (let r = 0; r < R.ROWS; r++) for (let c = 0; c < R.COLS; c++) if (R.canBuildCell(st, c, r)) g.strokeRect(c * T + 4.5, r * T + 4.5, T - 9, T - 9); }
  // selected tower: its range as a thin ring (blue = yours)
  const sel = V.sel && st.towers.find((t) => t.id === V.sel);
  if (sel) { g.beginPath(); g.arc(sel.x, sel.y, R.range(sel), 0, Math.PI * 2); g.fillStyle = 'rgba(74,163,230,.10)'; g.fill(); g.strokeStyle = 'rgba(132,205,240,.7)'; g.lineWidth = 1; g.stroke(); }
  // y-sorted pieces
  const L = [];
  L.push({ y: R.HALL.y, d: () => { const hs = V.hallShake > 0 ? Math.round(Math.sin(now * 60) * 2) : 0; spr(g, 'village_hall.png', hallState(st), 0, R.HALL.x + hs, R.HALL.y); } });
  for (const t of st.towers) L.push({ y: t.y + 2, d: () => { const ts = towerSprite(t); const sq = t.ft > 0 ? 1 : 0; spr(g, ts.n, ts.col, ts.row, t.x, t.y + 4 + sq); } });
  for (const f of V.fx) if (f.ty === 'death') L.push({ y: f.y - 1, d: () => drawDeath(g, f, now) });
  for (const r0 of st.raiders) L.push({ y: r0.y, d: () => {
    const wf = walkFrame(r0.k, r0.dir, now, r0.id); spr(g, wf.n, wf.col, wf.row, r0.x, r0.y, { scale: UNIT });
    if (r0.slowF > 0) { g.globalAlpha = 0.45; spr(g, wf.n, wf.col, wf.row, r0.x, r0.y, { src: A.ice[wf.n], scale: UNIT }); g.globalAlpha = 1; }
    if (r0.ht > 0) { g.globalAlpha = 0.85; spr(g, wf.n, wf.col, wf.row, r0.x, r0.y, { src: A.white[wf.n], scale: UNIT }); g.globalAlpha = 1; }
    if (V.selR === r0.id) { g.strokeStyle = 'rgba(224,60,50,.9)'; g.lineWidth = 1; g.beginPath(); g.ellipse(r0.x, r0.y, 9 * UNIT, 4 * UNIT, 0, 0, Math.PI * 2); g.stroke(); }
  } });
  L.sort((a, b) => a.y - b.y).forEach((o) => o.d());
  // shots
  for (const p of st.shots) {
    const n = SHOT[p.k];
    if (p.k === 'rock') { const f = Math.min(1, p.t / p.T), hgt = Math.sin(f * Math.PI) * 42; g.fillStyle = 'rgba(15,16,32,.35)'; g.beginPath(); g.ellipse(p.x, p.y, 4, 2, 0, 0, Math.PI * 2); g.fill(); spr(g, n, Math.floor(p.t * 12) % 4, 0, p.x, p.y - hgt); }
    else spr(g, n, p.h ?? 0, 0, p.x, p.y);
  }
  // hit puffs
  for (const f of V.fx) if (f.ty === 'hit') { const I = info('fx_hits.png'), row = I.rows.indexOf(FXROW[f.k]), fr = Math.floor((now - f.t0) * I.fps); if (fr < I.frames_per_row[row]) spr(g, 'fx_hits.png', fr, row, f.x, f.y, { scale: f.big ? 1.5 : 1 }); }
  // clouds over the open water, drawn in screen space so they always sit fully inside the view
  g.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  const cl = info('clouds_sheet.png').cells; g.globalAlpha = 0.92;
  const ar = V.area || { x: 0, y: 0, w: g.canvas.width / V.dpr, h: g.canvas.height / V.dpr };
  for (const [fx, fy, i] of CLOUDS) { const c = cl[i % cl.length]; const drift = Math.sin(now * 0.15 + i) * 6;
    const x = ar.x + 4 + fx * Math.max(0, ar.w - c[2] - 8) + drift, y = ar.y + 4 + fy * Math.max(0, ar.h - c[3] - 8);
    const cx = Math.max(ar.x + 2, Math.min(ar.x + ar.w - c[2] - 2, x)), cy = Math.max(ar.y + 2, Math.min(ar.y + ar.h - c[3] - 2, y));
    g.drawImage(A.img['clouds_sheet.png'], c[0], c[1], c[2], c[3], Math.round(cx), Math.round(cy), c[2], c[3]); }
  g.globalAlpha = 1;
}
function drawDeath(g, f, now) {
  const n = DEATH[f.k], I = info(n), age = now - f.t0, fr = Math.min(I.frames - 1, Math.floor(age * I.fps)); const hold = I.frames / I.fps;
  if (age > hold + 1.2) return; g.globalAlpha = age > hold + 0.8 ? Math.max(0, 1 - (age - hold - 0.8) / 0.4) : 1;
  const [w] = cellOf(n), pv = I.pivot; const row = rowIx(n, f.face); spr(g, n, fr, row, f.x, f.y, { pivot: row === 1 ? [w - pv[0], pv[1]] : pv, scale: UNIT }); g.globalAlpha = 1;
}
