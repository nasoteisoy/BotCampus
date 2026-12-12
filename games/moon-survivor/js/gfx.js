// Moon Survivor renderer, Kingshot-style art set (Lead: Art, art/manifest.json): ortho camera 50 deg up, 45 deg turn, no tile grid.
// Game logic is on the ground plane (x, y = feet). On screen a ground y is squashed by PY (0.8) and every unit is drawn with its manifest feet pivot on that point.
// Rules from Art: integer scaling only (art px = D*SCALE device px), imageSmoothingEnabled = false, soft ellipse shadows, draw order sorted by feet y, world art used as-is.
// Code stand-ins (not in the art folder): shop gun icons, red alien goo orb, damage numbers, soft shadows, rings, brute charge warning, and two recolours (see RECOLOUR).
import * as R from './rules.js';
export const A = { meta: null };
const TAU = Math.PI * 2, PY = R.PY;
export const SCALE = (() => { const n = parseInt(new URLSearchParams(location.search).get('scale'), 10); return n >= 1 && n <= 3 ? n : 1; })();
const FPS = { walk: 12, idle: 3, death: 10 }; // from manifest notes
// Anything listed here is recoloured in code so Chumi's colours hold: the cyan gem becomes gold (reward), the red cross on the med pack becomes green (heal).
const RECOLOUR = { xpgem: 'gold', health: 'green' };
const DIRS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE']; // clockwise from east on screen, same order as every sheet row
const DEATH_ROW = { E: 'SE', SE: 'SE', S: 'S', SW: 'SW', W: 'SW', NW: 'NW', N: 'NE', NE: 'NE' };
const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const ctx2 = (c) => c.getContext('2d', { willReadFrequently: true });
const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
function slice(img, fw, fh, cols, rows = 1) { const out = []; for (let r = 0; r < rows; r++) { const row = []; for (let c = 0; c < cols; c++) { const k = cvs(fw, fh); ctx2(k).drawImage(img, c * fw, r * fh, fw, fh, 0, 0, fw, fh); row.push(k); } out.push(row); } return out; }
const tintCache = new WeakMap();
function tint(src, col) { let m = tintCache.get(src); if (!m) tintCache.set(src, (m = {})); if (m[col]) return m[col]; const c = cvs(src.width, src.height), g = ctx2(c); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); return (m[col] = c); }
function remap(src, fn) { const c = cvs(src.width, src.height), g = ctx2(c); g.drawImage(src, 0, 0); const d = g.getImageData(0, 0, c.width, c.height), a = d.data; for (let i = 0; i < a.length; i += 4) { if (a[i + 3] === 0) continue; const o = fn(a[i], a[i + 1], a[i + 2]); a[i] = o[0]; a[i + 1] = o[1]; a[i + 2] = o[2]; } g.putImageData(d, 0, 0); return c; }
function rgb2hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; } return [h, s, l]; }
function hsl2rgb(h, s, l) { const f = (n) => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)]; }
const RECOLOUR_FN = {
  gold: (r, g, b) => { const [h, s, l] = rgb2hsl(r, g, b); return h > 150 && h < 230 && s > 0.2 ? hsl2rgb(45 + (h - 185) * 0.2, Math.min(1, s * 1.05), l) : [r, g, b]; },
  green: (r, g, b) => { const [h, s, l] = rgb2hsl(r, g, b); return s > 0.35 && (h < 25 || h > 335) ? hsl2rgb(135, Math.min(1, s * 0.95), l) : [r, g, b]; },
};

// ----- soft shadows and hard-edged rings (cached) -----
const cache = {};
function softShadow(rx, ry) { const k = 'ss' + rx + 'x' + ry; if (!cache[k]) { const c = cvs(rx * 2 + 6, ry * 2 + 6), g = c.getContext('2d'); g.translate(rx + 3, ry + 3); g.scale(1, ry / rx); const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx); gr.addColorStop(0, 'rgba(10,12,24,.5)'); gr.addColorStop(0.55, 'rgba(10,12,24,.34)'); gr.addColorStop(1, 'rgba(10,12,24,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); cache[k] = c; } return cache[k]; }
function pxShape(key, w, h, fn) { if (!cache[key]) { const c = cvs(w, h), g = ctx2(c), d = g.createImageData(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = fn(x, y); if (o) { const i = (y * w + x) * 4; d.data[i] = o[0]; d.data[i + 1] = o[1]; d.data[i + 2] = o[2]; d.data[i + 3] = o[3]; } } g.putImageData(d, 0, 0); cache[key] = c; } return cache[key]; }
const ellV = (x, y, cx, cy, rx, ry) => ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2;
const ringOf = (rx, ry, col, fill) => pxShape('rg' + rx + 'x' + ry + col, rx * 2 + 4, ry * 2 + 4, (x, y) => { const v = ellV(x, y, rx + 2, ry + 2, rx, ry), vi = ellV(x, y, rx + 2, ry + 2, rx - 1.6, ry - 1.2); if (v <= 1 && vi > 1) return col; return v <= 1 && fill ? fill : null; });
const RED = [232, 96, 76, 200], BLUE = [90, 160, 235, 245];

// ----- art loading -----
export const SPR = { astro: {}, alien: {}, tiles: [], props: {}, fx: {} };
const PIV = {}, BBOX = {};
const ALIEN_ART = { blob: 'blob', eye: 'bug', brute: 'brute' };
function loadChar(M, id, imgs) { const c = M.characters[id], out = { fw: c.frame_w, fh: c.frame_h, piv: c.pivot_feet, a: {} };
  for (const [name, def] of Object.entries(c.anims)) { const rows = def.rows; out.a[name] = { names: rows, f: slice(imgs[name], c.frame_w, c.frame_h, def.frames, rows.length), n: def.frames }; } return out; }
export async function loadArt() {
  try { A.meta = await (await fetch('art/manifest.json', { cache: 'no-cache' })).json(); } catch (e) { A.meta = null; }
  try { A.swap = await (await fetch('art/swap.json', { cache: 'no-cache' })).json(); } catch (e) { A.swap = null; } // optional drop-in art from Lead: Art (portraits, gun icons, seamless ground); missing file = code defaults
  const M = A.meta; if (!M) throw new Error('art manifest missing');
  const get = (f) => loadImg('art/' + f);
  const loadSet = async (id) => { const an = M.characters[id].anims, names = Object.keys(an), imgs = {}; await Promise.all(names.map(async (n) => { imgs[n] = await get(an[n].sheet); })); return loadChar(M, id, imgs); };
  SPR.astro = await loadSet('astro'); PIV.astro = SPR.astro.piv;
  for (const [k, id] of Object.entries(ALIEN_ART)) { SPR.alien[k] = await loadSet(id); PIV[k] = SPR.alien[k].piv; }
  const fxM = M.world.effects;
  const anim = async (name, files, def) => { SPR.fx[name] = { f: await Promise.all(files.map(get)), piv: def.pivot }; };
  const nums = (n) => Array.from({ length: n }, (_, i) => i);
  await anim('muzzle', nums(fxM.muzzle_flash.frames).map((i) => 'effects/muzzle_flash_' + i + '.png'), fxM.muzzle_flash);
  await anim('spark', nums(fxM.hit_spark.frames).map((i) => 'effects/hit_spark_' + i + '.png'), fxM.hit_spark);
  await anim('poof', nums(fxM.death_poof.frames).map((i) => 'effects/death_poof_' + i + '.png'), fxM.death_poof);
  await anim('dust', nums(fxM.footstep_dust.frames).map((i) => 'effects/footstep_dust_' + i + '.png'), fxM.footstep_dust);
  await anim('bolt', nums(8).map((i) => 'effects/laser_bolt_' + i * 45 + '.png'), fxM.laser_bolt);
  const P = M.world.props;
  for (const [k, d] of Object.entries(P)) { let im = await get(d.file); if (!im) throw new Error('missing ' + d.file); let c = cvs(im.width, im.height); ctx2(c).drawImage(im, 0, 0); if (RECOLOUR[k]) c = remap(c, RECOLOUR_FN[RECOLOUR[k]]); SPR.props[k] = c; PIV[k] = d.pivot; }
  for (const f of groundList()) SPR.tiles.push(await get(f));
  await loadSwapArt();
  PIV.gem = PIV.xpgem; PIV.med = PIV.health; SPR.props.gem = SPR.props.xpgem; SPR.props.med = SPR.props.health;
  for (const k of ['astro', ...Object.keys(ALIEN_ART)]) { const s = k === 'astro' ? SPR.astro : SPR.alien[k]; BBOX[k] = bbox(s.a.idle.f[s.a.idle.names.indexOf('S')][0]); }
  BBOX.gem = bbox(SPR.props.gem); BBOX.med = bbox(SPR.props.med);
  buildGround(); buildDecor();
}
function bbox(c) { const d = ctx2(c).getImageData(0, 0, c.width, c.height).data; let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return { x0, y0, x1, y1 }; }

// ----- swap points (art/swap.json) -----
// swap.json: { "ground": { "tiles": ["world/ground_0.png", ...], "mix": false },
//              "portraits": { "astro": "ui/portrait_astro.png", "blob": ..., "eye": ..., "brute": ..., "gem": ..., "med": ... },
//              "gun_icons": { "blaster": "ui/gun_blaster.png", "zapper": ..., "scatter": ..., "rail": ... } }
// Every path is relative to art/. A null or missing entry keeps the current code default. A listed file that fails to load also falls back.
const groundList = () => { const g = A.swap && A.swap.ground; return g && Array.isArray(g.tiles) && g.tiles.length ? g.tiles : ['world/ground_0.png']; };
const groundMix = () => !!(A.swap && A.swap.ground && A.swap.ground.mix);
SPR.portraits = {}; SPR.portraitsBig = {}; SPR.guns = {}; SPR.portraitArt = {};
async function loadSwapArt() {
  const S = A.swap || {};
  for (const [k, f] of Object.entries(S.portraits || {})) if (typeof f === 'string') { const im = await loadImg('art/' + f); if (im) { const c = cvs(im.width, im.height); ctx2(c).drawImage(im, 0, 0); SPR.portraits[k] = c; SPR.portraitArt[k] = 'art/' + f; } }
  for (const [k, f] of Object.entries(S.portraits_large || {})) if (typeof f === 'string') { const im = await loadImg('art/' + f); if (im) SPR.portraitsBig[k] = 'art/' + f; }
  for (const [k, f] of Object.entries(S.gun_icons || {})) if (typeof f === 'string') { const im = await loadImg('art/' + f); if (im) SPR.guns[k] = 'art/' + f; }
}
export const gunIsArt = (id) => !!SPR.guns[id];

// ----- ground (3 seamless 256 px tiles, random per cell, no grid look) + crater decals, baked once -----
export const GROUND = { c: null }; const DECOR = []; const CELL = new Map(); // r2: tile index baked per 256 px cell, reused outside the arena so a cell cut by the arena edge keeps one tile
export const GH = Math.ceil(R.H * PY); // arena height on screen
const gy = (y) => y * PY;
function rngMaker(seed) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; }
const nearAny = (x, y, m) => R.PORTALS.some((p) => Math.hypot(p.x - x, p.y - y) < m + 45) || R.OBST.some((o) => Math.hypot(o.x - x, o.y - y) < m + o.r) || Math.hypot(x - R.W / 2, y - R.H / 2) < m * 0.7;
function buildGround() {
  const c = cvs(R.W, GH), g = ctx2(c); g.imageSmoothingEnabled = false; const rn = rngMaker(777);
  // ground: tiles from swap.json (default ground_0 only). mix=true picks a random tile per cell; keep it false until the tiles are seamless with each other.
  const tlist = SPR.tiles.filter(Boolean); CELL.clear(); for (let ty = 0; ty < Math.ceil(GH / 256); ty++) for (let tx = 0; tx < Math.ceil(R.W / 256); tx++) { const ti = groundMix() && tlist.length > 1 ? Math.floor(rn() * tlist.length) : 0; CELL.set(tx + ',' + ty, ti); g.drawImage(tlist[ti], tx * 256, ty * 256); }
  const put = (k, x, y) => { const im = SPR.props[k], p = PIV[k]; g.drawImage(im, Math.round(x - p[0]), Math.round(gy(y) - p[1])); };
  // craters: about half of the old count (was up to 7 big + 12 small), and none inside the clear zones around spawn portals or the player's start
  const clearCrater = (x, y, m) => R.PORTALS.some((p) => Math.hypot(p.x - x, (p.y - y) * PY) < m + 95) || Math.hypot(x - R.W / 2, (y - R.H / 2) * PY) < m + 110 || R.OBST.some((o) => Math.hypot(o.x - x, o.y - y) < m + o.r + 10);
  const placed = [];
  const far = (x, y) => placed.every((q) => Math.hypot(q[0] - x, q[1] - y) > 70);
  for (let i = 0, n = 0; i < 400 && n < 4; i++) { const x = 70 + rn() * (R.W - 140), y = 80 + rn() * (R.H - 160); if (clearCrater(x, y, 40) || !far(x, y)) continue; put('crater0', x, y); placed.push([x, y]); n++; }
  for (let i = 0, n = 0; i < 600 && n < 6; i++) { const x = 40 + rn() * (R.W - 80), y = 50 + rn() * (R.H - 100); if (clearCrater(x, y, 24) || !far(x, y)) continue; put('crater1', x, y); placed.push([x, y]); n++; }
  GROUND.c = c;
}
function buildDecor() {
  const rn = rngMaker(4242); DECOR.length = 0; const [lander, dome] = R.OBST;
  DECOR.push({ k: 'lander', x: lander.x, y: lander.y }, { k: 'dome', x: dome.x, y: dome.y }, { k: 'flag', x: lander.x + 84, y: lander.y + 30 }); // flag path and pivot come from art/manifest.json (world.props.flag), so a later flag swap is a manifest edit
  for (let i = 0, n = 0; i < 800 && n < 22; i++) { const x = 30 + rn() * (R.W - 60), y = 50 + rn() * (R.H - 100); if (nearAny(x, y, 40)) continue; DECOR.push({ k: 'rock' + Math.floor(rn() * 3), x, y }); n++; }
}

// ----- pictures for cards / HUD (trimmed, integer-scaled) -----
const picCache = {};
function trimmed(c) { const b = bbox(c); if (b.x1 < 0) return c; const o = cvs(b.x1 - b.x0 + 1, b.y1 - b.y0 + 1); ctx2(o).drawImage(c, -b.x0, -b.y0); return o; }
const pkey = (key) => key === 'coin' ? 'gem' : key === 'medkit' ? 'med' : key;
export const picIsArt = (key) => !!SPR.portraits[pkey(key)]; // true when a smooth rendered portrait from swap.json is used
export function bigPic(key) { return SPR.portraitsBig[pkey(key)] || pic(key, 150); } // title / game over portrait (smooth 512 render when present)
export const bigPicIsArt = (key) => !!SPR.portraitsBig[pkey(key)];
function sourceFor(key) { const pk = pkey(key); if (SPR.portraits[pk]) return SPR.portraits[pk]; if (key === 'astro') { const s = SPR.astro.a.idle; return s.f[s.names.indexOf('S')][0]; } if (SPR.alien[key]) { const s = SPR.alien[key].a.idle; return s.f[s.names.indexOf('S')][0]; } if (key === 'coin') return SPR.props.gem; if (key === 'medkit') return SPR.props.med; return null; }
export function pic(key, maxPx = 96) { const ck = key + maxPx; if (picCache[ck]) return picCache[ck]; const src = sourceFor(key); if (!src) return ''; if (SPR.portraitArt[pkey(key)]) return (picCache[ck] = SPR.portraitArt[pkey(key)]); const t = trimmed(src); const big = Math.max(t.width, t.height);
  // Portraits are never upscaled: native size when it fits, otherwise the largest whole-number downscale that fits maxPx. Upscaling is left to the screen at the same integer density as the game.
  const o = big > maxPx ? (() => { const k = Math.ceil(big / maxPx), c = cvs(Math.ceil(t.width / k), Math.ceil(t.height / k)), q = ctx2(c); q.imageSmoothingEnabled = true; q.imageSmoothingQuality = 'high'; q.drawImage(t, 0, 0, c.width, c.height); return c; })() : t;
  return (picCache[ck] = o.toDataURL()); }
// shop gun icons (stand-ins): chunky white toy blasters with blue/orange trim, drawn in code, 128x64
function rr(g, x, y, w, h, r, fill) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, fill[0]); gr.addColorStop(1, fill[1]); g.fillStyle = gr; g.fill(); g.lineWidth = 3; g.strokeStyle = '#1b2236'; g.stroke(); }
const WHITE = ['#ffffff', '#c9d0e4'], GREY = ['#aab3c8', '#6c7690'], DARK = ['#59627c', '#323a52'], BLUEC = ['#7fd0ff', '#2f7fe0'], ORANGE = ['#ffb25e', '#e8741c'], CYAN = ['#d8fbff', '#52d6f0'];
const GUNDRAW = {
  blaster: (g) => { rr(g, 28, 40, 18, 20, 5, DARK); rr(g, 14, 18, 62, 30, 12, WHITE); rr(g, 70, 24, 34, 16, 6, GREY); rr(g, 98, 20, 16, 24, 6, BLUEC); rr(g, 24, 28, 38, 7, 3, ORANGE); rr(g, 40, 8, 24, 12, 5, BLUEC); },
  zapper: (g) => { rr(g, 22, 44, 36, 16, 7, DARK); rr(g, 10, 14, 54, 34, 14, WHITE); rr(g, 58, 22, 48, 14, 6, GREY); rr(g, 100, 19, 14, 20, 7, CYAN); rr(g, 20, 24, 28, 7, 3, ORANGE); rr(g, 66, 12, 20, 9, 4, BLUEC); },
  scatter: (g) => { rr(g, 22, 42, 18, 18, 5, DARK); rr(g, 8, 18, 50, 32, 12, WHITE); rr(g, 54, 12, 48, 15, 6, GREY); rr(g, 54, 38, 48, 15, 6, GREY); rr(g, 98, 4, 18, 56, 8, BLUEC); rr(g, 18, 28, 26, 7, 3, ORANGE); },
  rail: (g) => { rr(g, 18, 40, 16, 18, 5, DARK); rr(g, 4, 22, 42, 26, 11, WHITE); rr(g, 40, 28, 78, 12, 5, GREY); rr(g, 52, 16, 11, 36, 5, BLUEC); rr(g, 82, 16, 11, 36, 5, BLUEC); rr(g, 112, 26, 12, 16, 6, CYAN); rr(g, 12, 30, 22, 6, 3, ORANGE); },
};
const gunCache = {};
export function gunPic(id) { if (SPR.guns[id]) return SPR.guns[id]; if (gunCache[id]) return gunCache[id]; const c = cvs(128, 64), g = c.getContext('2d'); g.lineJoin = 'round'; GUNDRAW[id](g); return (gunCache[id] = c.toDataURL()); }
// tap hit-box in screen px relative to the feet pivot (visible body, padded)
export function box(key) { const b = BBOX[key], p = PIV[key]; if (!b || !p) return null; return { l: b.x0 - p[0], t: b.y0 - p[1], r: b.x1 + 1 - p[0], b: b.y1 + 1 - p[1] }; }
export const gp = (x, y, lift = 0) => ({ x, y: y * PY - lift }); // ground point -> screen-world point (what the fx layer uses)

// ----- direction + frame picking -----
export const sAng = (a) => Math.atan2(Math.sin(a) * PY, Math.cos(a)); // ground angle -> on-screen angle
export const dirIdx = (a) => ((Math.round(sAng(a) / (Math.PI / 4)) % 8) + 8) % 8; // 0=E, 1=SE, 2=S ... same as the sheet rows
const rowOf = (set, name, d) => set.a[name].names.indexOf(DIRS[d]);
export function astroFrame(st, V) {
  const p = st.player, S = SPR.astro, d = dirIdx(p.face);
  if (st.over) { if (V.overAt == null) V.overAt = V.now; const rn = S.a.death.names.indexOf(DEATH_ROW[DIRS[d]]); return { c: S.a.death.f[rn][Math.min(2, Math.floor((V.now - V.overAt) * FPS.death))], f: -1 }; }
  V.overAt = null; const moving = Math.hypot(p.vx, p.vy) > 8; let f, c;
  if (moving) { f = Math.floor(V.now * FPS.walk) % S.a.walk.n; c = S.a.walk.f[rowOf(S, 'walk', d)][f]; } else { f = -1; c = S.a.idle.f[rowOf(S, 'idle', d)][Math.floor(V.now * FPS.idle) % 2]; }
  if (p.hurtT > 0) c = p.hurtT > 0.27 ? S.a.hurt.f[rowOf(S, 'hurt', d)][0] : tint(c, p.hurtT > 0.2 ? '#ffffff' : '#ff4a3c');
  return { c, f };
}
export function alienFrame(e, V) {
  const S = SPR.alien[e.k], d = dirIdx(e.mode === 'dash' || e.mode === 'wind' ? Math.atan2(e.dy, e.dx) : e.face);
  if (e.flash > 0) { const h = S.a.hit.f[rowOf(S, 'hit', d)][0]; return e.flash > 0.06 ? tint(h, '#ffffff') : h; }
  if (e.mode === 'wind') return S.a.idle.f[rowOf(S, 'idle', d)][Math.floor(V.now * FPS.idle) % 2];
  return S.a.walk.f[rowOf(S, 'walk', d)][Math.floor((V.now + e.id * 0.137) * FPS.walk) % S.a.walk.n];
}
export const deathFrame = (kind, face, i) => { const S = kind === 'astro' ? SPR.astro : SPR.alien[kind]; return S.a.death.f[S.a.death.names.indexOf(DEATH_ROW[DIRS[dirIdx(face)]])][Math.min(2, i)]; };
const put = (g, c, key, fx, fy) => g.drawImage(c, Math.round(fx - PIV[key][0]), Math.round(fy - PIV[key][1]));
const SHADOW = { astro: [15, 6], blob: [12, 5], eye: [17, 6], brute: [38, 13] }, RING = { blob: 16, eye: 20, brute: 44 };

// ----- draw -----
export const camera = { x: 0, y: 0 };
export function draw(g, st, V) {
  const { area, dpr } = V, p = st.player, SD = V.sd = V.D * SCALE;
  g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.fillStyle = '#05060c'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  const ax = Math.round(area.x * dpr), ay = Math.round(area.y * dpr), aw = Math.round(area.w * dpr), ah = Math.round(area.h * dpr);
  const vw = aw / SD, vh = ah / SD; camera.x = Math.round(vw >= R.W ? R.W / 2 : Math.max(vw / 2, Math.min(R.W - vw / 2, p.x))); camera.y = Math.round(vh >= GH ? GH / 2 : Math.max(vh / 2, Math.min(GH - vh / 2, gy(p.y) - 14)));
  V.tx = Math.round(ax + aw / 2 - camera.x * SD + V.shakeX * dpr); V.ty = Math.round(ay + ah / 2 - camera.y * SD + V.shakeY * dpr); V.cam = { x: camera.x, y: camera.y };
  // r2: background fills the whole canvas (also under the HUD bands and the landscape side margins). Outside the arena the same ground tiles continue on the same 256 px grid; outside cells use ground_0 (all tiles share edges, so joins stay seamless). Camera and play area are unchanged.
  if (GROUND.c) { g.save(); g.setTransform(SD, 0, 0, SD, V.tx, V.ty); g.imageSmoothingEnabled = false;
    const t0 = SPR.tiles.filter(Boolean)[0], cw = g.canvas.width, ch = g.canvas.height;
    const vx0 = -V.tx / SD, vy0 = -V.ty / SD, vx1 = (cw - V.tx) / SD, vy1 = (ch - V.ty) / SD;
    if (t0 && (vx0 < 0 || vy0 < 0 || vx1 > R.W || vy1 > GH)) { for (let ty = Math.floor(vy0 / 256); ty * 256 < vy1; ty++) for (let tx = Math.floor(vx0 / 256); tx * 256 < vx1; tx++) { const ti = CELL.get(tx + ',' + ty); g.drawImage(ti != null && SPR.tiles[ti] ? SPR.tiles[ti] : t0, tx * 256, ty * 256); } }
    g.drawImage(GROUND.c, 0, 0); g.restore(); }
  g.save(); g.beginPath(); g.rect(0, 0, g.canvas.width, g.canvas.height); g.clip(); g.setTransform(SD, 0, 0, SD, V.tx, V.ty); g.imageSmoothingEnabled = false;
  if (GROUND.c) g.drawImage(GROUND.c, 0, 0);
  const list = [];
  for (const q of R.PORTALS) list.push({ y: q.y - 1000, fn: () => put(g, SPR.props.portal, 'portal', q.x, gy(q.y)) }); // portals are ground decals: always under everything
  for (const d of DECOR) list.push({ y: d.y, fn: () => put(g, SPR.props[d.k], d.k, d.x, gy(d.y)) });
  if (!V.titleView) {
    // ground layer: soft shadows, rings, pickups, brute charge warning
    for (const e of st.enemies) { const [rx, ry] = SHADOW[e.k], rg = RING[e.k]; g.drawImage(softShadow(rx, ry), Math.round(e.x - rx - 3), Math.round(gy(e.y) - ry - 3)); const ry2 = Math.round(rg * 0.8); g.drawImage(ringOf(rg, ry2, RED), Math.round(e.x - rg - 2), Math.round(gy(e.y) - ry2 - 2)); }
    for (const e of st.enemies) if (e.k === 'brute' && e.mode === 'wind') { const a = Math.atan2(e.dy, e.dx), f = 0.3 + 0.22 * Math.sin(V.now * 30); g.save(); g.translate(e.x, gy(e.y)); g.scale(1, PY); g.rotate(a); g.fillStyle = 'rgba(224,60,50,' + f + ')'; g.fillRect(10, -20, 240, 40); g.strokeStyle = 'rgba(255,120,100,.9)'; g.lineWidth = 2; g.strokeRect(10, -20, 240, 40); g.restore(); }
    for (const c of st.pickups) { const bob = Math.round(Math.sin(V.now * 6 + c.id) * 1.5); if (c.t === 'coin') { g.drawImage(softShadow(8, 3), Math.round(c.x - 11), Math.round(gy(c.y) - 6)); put(g, SPR.props.gem, 'gem', c.x, gy(c.y) + bob - 3); }
      else { const fl = c.age > 10 && Math.floor(V.now * 6) % 2 ? 0.4 : 1; g.globalAlpha = fl; g.drawImage(ringOf(16, 12, [92, 240, 138, 210]), Math.round(c.x - 18), Math.round(gy(c.y) - 14)); put(g, SPR.props.med, 'med', c.x, gy(c.y) + bob - 3); g.globalAlpha = 1; } }
    g.drawImage(softShadow(SHADOW.astro[0], SHADOW.astro[1]), Math.round(p.x - SHADOW.astro[0] - 3), Math.round(gy(p.y) - SHADOW.astro[1] - 3)); g.drawImage(ringOf(22, 17, BLUE, [74, 163, 230, 36]), Math.round(p.x - 24), Math.round(gy(p.y) - 19));
    // y-sorted layer (feet y)
    for (const e of st.enemies) list.push({ y: e.y, fn: () => put(g, alienFrame(e, V), e.k, e.x, gy(e.y)) });
    for (const q of V.fx) if (q.k === 'dead') list.push({ y: q.gy, fn: () => { put(g, deathFrame(q.kind, q.face, Math.floor((q.max - q.life) * FPS.death)), q.kind, q.x, gy(q.gy)); } });
    const af = astroFrame(st, V); const blink = p.inv > 0 && !st.over && p.hurtT <= 0 && Math.floor(V.now * 20) % 2 === 0;
    if (af.f !== V.lastStep) { if (af.f === 0 || af.f === 4) V.fx.push({ k: 'anim', img: 'dust', fps: 12, n: 4, x: p.x, y: gy(p.y), vx: 0, vy: 0, life: 0.34, max: 0.34 }); V.lastStep = af.f; }
    list.push({ y: p.y, fn: () => { g.globalAlpha = blink ? 0.6 : 1; put(g, af.c, 'astro', p.x, gy(p.y)); g.globalAlpha = 1; } });
  }
  list.sort((a, b) => a.y - b.y); for (const it of list) it.fn();
  if (!V.titleView) {
    const bolts = SPR.fx.bolt; for (const b of st.bullets) { const a = sAng(Math.atan2(b.vy, b.vx)), k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8; g.drawImage(bolts.f[k], Math.round(b.x - bolts.piv[0]), Math.round(gy(b.y) - 26 - bolts.piv[1])); }
    for (const b of st.eb) if (b.orb) { const x = Math.round(b.x), y = Math.round(gy(b.y) - 22), pu = 1 + 0.12 * Math.sin(V.now * 18); g.drawImage(softShadow(6, 3), x - 9, Math.round(gy(b.y)) - 6); const gr = g.createRadialGradient(x - 2, y - 2, 1, x, y, 8 * pu); gr.addColorStop(0, '#ffd9c8'); gr.addColorStop(0.35, '#f0604c'); gr.addColorStop(1, '#8a1e1a'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, 7.5 * pu, 0, TAU); g.fill(); g.strokeStyle = 'rgba(70,10,10,.8)'; g.lineWidth = 1.5; g.stroke(); }
    for (const q of V.fx) { const f = q.life / q.max;
      if (q.k === 'anim') { const fr = SPR.fx[q.img], i = Math.min(fr.f.length - 1, Math.floor((q.max - q.life) * q.fps)); g.drawImage(fr.f[i], Math.round(q.x - fr.piv[0]), Math.round(q.y - fr.piv[1])); }
      else if (q.k === 'ring') { g.beginPath(); g.ellipse(q.x, q.y, q.r0 + (q.r1 - q.r0) * (1 - f), (q.r0 + (q.r1 - q.r0) * (1 - f)) * PY, 0, 0, TAU); g.strokeStyle = q.c.replace('A', String(f * 0.9)); g.lineWidth = 2; g.stroke(); }
      else if (q.k === 'num') { g.font = '800 9px system-ui, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(255,255,255,' + Math.min(1, f * 1.6) + ')'; g.strokeStyle = 'rgba(0,0,0,' + f * 0.7 + ')'; g.lineWidth = 2; g.strokeText(q.t, Math.round(q.x), Math.round(q.y)); g.fillText(q.t, Math.round(q.x), Math.round(q.y)); }
      else if (q.k === 'pix') { g.fillStyle = q.c.replace('A', String(Math.min(1, f * 1.4))); g.fillRect(Math.round(q.x), Math.round(q.y), q.size, q.size); } }
  }
  g.restore();
}
export const toWorld = (V, cx, cy) => ({ x: (cx * V.dpr - V.tx) / V.sd, y: (cy * V.dpr - V.ty) / V.sd }); // screen-world px (y already squashed)
