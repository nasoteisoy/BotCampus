// Pixel world builder: grass/road/curbs/fence/scenery per track theme, car slices + colour variants, minimap.
(function (root) {
'use strict';
const C = SSCore;
const THEMES = {
  grass:  { bg: '#4e8c3e', ground: [[78,140,62],[70,128,56],[88,152,68],[62,116,52]], fleck: [230,210,90], road: [[60,62,70],[70,72,80],[52,54,60]], line: [230,220,170], curb: [[220,60,50],[235,235,235]], fence: [[122,84,50],[190,150,96]], deco: 'tree', trees: [[[34,88,40],[48,112,50],[72,146,66]]] },
  autumn: { bg: '#6f7d3a', ground: [[118,130,58],[108,120,52],[130,140,64],[96,110,48]], fleck: [240,170,60], road: [[64,60,64],[76,70,74],[54,50,56]], line: [240,214,150], curb: [[230,120,40],[240,236,220]], fence: [[104,70,44],[176,132,84]], deco: 'tree', trees: [[[150,52,30],[200,90,34],[232,150,52]], [[170,100,24],[214,150,40],[244,206,80]], [[120,40,36],[176,62,44],[214,104,60]]] },
  desert: { bg: '#d8b46e', ground: [[222,184,110],[210,172,100],[232,196,124],[196,158,92]], fleck: [168,120,70], road: [[92,84,84],[104,96,96],[80,72,72]], line: [250,236,190], curb: [[226,98,40],[244,240,226]], fence: [[110,70,42],[170,124,80]], deco: 'cactus' },
  snow:   { bg: '#e2ebf5', ground: [[232,240,248],[220,230,242],[240,246,252],[206,220,236]], fleck: [150,190,235], road: [[70,76,92],[80,86,102],[60,66,82]], line: [220,236,255], curb: [[56,120,214],[240,248,255]], fence: [[84,112,156],[160,196,228]], deco: 'pine' },
};
function rngMk(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function maskOf(W, H, fn) {
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.lineJoin = 'round'; g.lineCap = 'butt'; g.strokeStyle = '#fff'; fn(g);
  const d = g.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  return m;
}
const rgb = c => 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
function pcirc(g, x, y, r, col) { g.fillStyle = typeof col === 'string' ? col : rgb(col); for (let dy = -r; dy <= r; dy++) { const w = Math.floor(Math.sqrt(r * r - dy * dy + .5)); g.fillRect(x - w, y + dy, 2 * w + 1, 1); } }
const seedOf = s => { let h = 7; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };

function buildWorld(tr) {
  const W = tr.W, H = tr.H, n = tr.n, th = THEMES[tr.theme], half = tr.half, rnd = rngMk(seedOf(tr.id));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d');
  const path = (c, i0, i1) => { c.beginPath(); for (let i = i0; i <= i1; i++) { const k = i % n; if (i === i0) c.moveTo(tr.px[k], tr.py[k]); else c.lineTo(tr.px[k], tr.py[k]); } };
  const roadM = maskOf(W, H, c => { path(c, 0, n); c.closePath(); c.lineWidth = half * 2; c.stroke(); });
  const curbM = maskOf(W, H, c => { path(c, 0, n); c.closePath(); c.lineWidth = (half + 4) * 2; c.stroke(); });
  const redM = maskOf(W, H, c => { c.lineWidth = (half + 4) * 2; for (let k = 0; k < n; k += 10) { path(c, k, Math.min(k + 5, n)); c.stroke(); } });
  const lineM = maskOf(W, H, c => { c.lineWidth = 2; for (let k = 0; k < n; k += 4) { path(c, k, Math.min(k + 2, n)); c.stroke(); } });
  const id = g.createImageData(W, H), d = id.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const m = y * W + x, i = m * 4; let c;
    if (roadM[m]) { const q = rnd(); c = lineM[m] ? th.line : q < .08 ? th.road[1] : q < .16 ? th.road[2] : th.road[0]; }
    else if (curbM[m]) c = redM[m] ? th.curb[0] : th.curb[1];
    else { const q = rnd(); c = th.ground[q < .6 ? 0 : q < .8 ? 1 : q < .93 ? 2 : 3]; if (rnd() < .006) c = th.fleck; }
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  g.putImageData(id, 0, 0);
  const px1 = (x, y, col) => { g.fillStyle = typeof col === 'string' ? col : rgb(col); g.fillRect(Math.round(x), Math.round(y), 1, 1); };

  // scenery outside the fence (top-down blobs with a cast shadow)
  const items = [];
  for (let t = 0; t < 1400 && items.length < 300; t++) {
    const x = 40 + rnd() * (W - 80), y = 40 + rnd() * (H - 80), r = rnd();
    if (C.project(tr, x, y, null).d < tr.D + 16) continue;
    items.push([Math.round(x), Math.round(y), r]);
  }
  items.sort((a, b) => a[1] - b[1]);
  for (const [x, y, r] of items) {
    if (th.deco === 'tree') {
      const rad = 5 + Math.floor(r * 4), pal = th.trees[Math.floor(r * 97) % th.trees.length];
      pcirc(g, x + 3, y + 3, rad, 'rgba(20,40,20,.45)'); pcirc(g, x, y, rad, pal[0]); pcirc(g, x - 1, y - 2, rad - 2, pal[1]); pcirc(g, x - 2, y - 3, Math.max(1, rad - 5), pal[2]);
    } else if (th.deco === 'pine') {
      const rad = 5 + Math.floor(r * 3);
      pcirc(g, x + 3, y + 3, rad, 'rgba(60,80,120,.35)'); pcirc(g, x, y, rad, [30, 84, 66]); pcirc(g, x - 1, y - 1, rad - 2, [44, 112, 84]); pcirc(g, x - 2, y - 2, Math.max(1, rad - 4), [240, 248, 255]);
    } else { // cactus: plus shape + shadow
      const hh = 5 + Math.floor(r * 4); g.fillStyle = 'rgba(120,80,40,.4)'; g.fillRect(x + 3, y - hh + 3, 3, hh * 2); g.fillRect(x - hh + 3, y + 3, hh * 2, 3);
      g.fillStyle = 'rgb(58,128,64)'; g.fillRect(x - 1, y - hh, 3, hh * 2 + 1); g.fillRect(x - hh, y - 1, hh * 2 + 1, 3); g.fillStyle = 'rgb(96,170,90)'; g.fillRect(x, y - hh, 1, hh * 2 + 1);
    }
    if (r > .75) { pcirc(g, x + 11, y + 6, 2, 'rgba(0,0,0,.3)'); pcirc(g, x + 10, y + 5, 2, [138, 143, 134]); px1(x + 9, y + 4, [190, 194, 186]); }
  }
  // fence at the edge of the drivable corridor
  for (const sd of [1, -1]) {
    let pOk = false, px = 0, py = 0;
    for (let i = 0; i <= n; i++) {
      const k = i % n, x = tr.px[k] - tr.ty[k] * tr.D * sd, y = tr.py[k] + tr.tx[k] * tr.D * sd;
      const ok = C.project(tr, x, y, null).d > tr.D - 4;
      if (ok && pOk) { const L = Math.hypot(x - px, y - py); for (let t = 0; t < L; t++) px1(px + (x - px) * t / L, py + (y - py) * t / L, th.fence[1]); }
      if (ok && i % 2 === 0) { g.fillStyle = rgb(th.fence[0]); g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3); px1(x, y - 1, th.fence[1]); }
      pOk = ok; px = x; py = y;
    }
  }
  // boost pads
  for (const b of tr.boosts) {
    const p = C.pointAt(tr, b), nx = -p.ty, ny = p.tx;
    for (let u = -26; u <= 26; u += .5) for (let v = -10; v <= 10; v += .5) {
      const t = (((v + Math.abs(u) * .45) % 9) + 9) % 9;
      px1(p.x + p.tx * v + nx * u, p.y + p.ty * v + ny * u, t < 3.2 ? [255, 220, 70] : [214, 112, 30]);
    }
  }
  // start / finish line
  { const p = C.pointAt(tr, 0), nx = -p.ty, ny = p.tx;
    for (let u = -half; u <= half; u += .5) for (let v = 0; v < 8; v += .5) px1(p.x + p.tx * (v - 4) + nx * u, p.y + p.ty * (v - 4) + ny * u, ((Math.floor((u + half) / 4) + Math.floor(v / 4)) & 1) ? [20, 20, 24] : [244, 244, 244]); }
  return cv;
}

function buildMini(tr, S) {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < tr.n; i++) { x0 = Math.min(x0, tr.px[i]); x1 = Math.max(x1, tr.px[i]); y0 = Math.min(y0, tr.py[i]); y1 = Math.max(y1, tr.py[i]); }
  const pad = 14, k = (S - 2 * pad) / Math.max(x1 - x0, y1 - y0), ox = pad + ((S - 2 * pad) - (x1 - x0) * k) / 2 - x0 * k, oy = pad + ((S - 2 * pad) - (y1 - y0) * k) / 2 - y0 * k;
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i <= tr.n; i++) { const j = i % tr.n; const X = tr.px[j] * k + ox, Y = tr.py[j] * k + oy; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = Math.max(5, S / 22) + 3; g.stroke(); g.strokeStyle = 'rgba(235,240,245,.92)'; g.lineWidth = Math.max(5, S / 22); g.stroke();
  const p = C.pointAt(tr, 0); g.fillStyle = '#111'; g.fillRect(p.x * k + ox - 4, p.y * k + oy - 4, 8, 8); g.fillStyle = '#fff'; g.fillRect(p.x * k + ox - 2, p.y * k + oy - 2, 4, 4);
  return { canvas: c, map: (x, y) => [x * k + ox, y * k + oy] };
}

// ---------- the car: 12 slices cut from the AI reference views (unchanged art) ----------
async function loadStack() {
  const META = await (await fetch('slices/sheet.json?v=1')).json();
  const img = new Image(); img.src = 'slices/sheet.png?v=1'; await img.decode();
  const { L, W, H, pad } = META, slices = [];
  const uni = document.createElement('canvas'); uni.width = L; uni.height = W; const u = uni.getContext('2d');
  for (let z = 0; z < H; z++) { const c = document.createElement('canvas'); c.width = L; c.height = W; c.getContext('2d').drawImage(img, 0, z * (W + pad), L, W, 0, 0, L, W); slices.push(c); u.drawImage(c, 0, 0); }
  u.globalCompositeOperation = 'source-in'; u.fillStyle = '#16301a'; u.fillRect(0, 0, L, W);
  return { META, slices, shadow: uni, tinted: { 0: slices } };
}
const HUES = [0, 214, 128, 50, 285, 176];   // red (original), blue, green, yellow, purple, teal
const COLORS = ['#e8414b', '#3f7be8', '#3fbf5a', '#f2c230', '#a45be0', '#2fc4b8'];
function hsl(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0; if (mx !== mn) { const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn); h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; } return [h, s, l]; }
function rgbOf(h, s, l) { const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < .5 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; }; const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255]; }
function tinted(stack, ci) {
  if (stack.tinted[ci]) return stack.tinted[ci];
  const out = stack.slices.map(src => {
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d'); g.drawImage(src, 0, 0);
    const id = g.getImageData(0, 0, c.width, c.height), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const r = d[i], gg = d[i + 1], b = d[i + 2]; if (d[i + 3] && r > gg * 1.6 && r > b * 1.6 && r > 90) { const [, s, l] = hsl(r, gg, b), o = rgbOf(HUES[ci] / 360, s, Math.min(.85, l + (ci === 3 ? .06 : 0))); d[i] = o[0]; d[i + 1] = o[1]; d[i + 2] = o[2]; } }
    g.putImageData(id, 0, 0); return c;
  });
  return (stack.tinted[ci] = out);
}
root.SSWorld = { THEMES, buildWorld, buildMini, loadStack, tinted, COLORS, HUES };
})(window);
