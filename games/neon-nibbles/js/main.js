(() => {
'use strict';
// ---------- Neon Nibbles: an original maze-chase game ----------
const HALF = ["###########","#o.........","#.##.##.##.","#.##.##.##.","#..........","#.##.#.####","#....#.....","####.###.##","####.#.....","####.#.###.","####.#.###-","    .  ##hh","####.#.####","####.#.....","####.#.###.","#..........","#.##.#.####","#.##.#.....","#o...#.###.","#.##.....#.","#.##.###.#.","#.##.#...#.","#..........","#.#####.##.","#..........","###########"];
const GRID = HALF.map(h => h + [...h.slice(0, 10)].reverse().join(''));
const ROWS = GRID.length, COLS = GRID[0].length;      // 26 x 21
const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];         // 0 right,1 down,2 left,3 up
const TUNNEL_ROW = 11, GATE = { x: 10, y: 10 }, DOOR_OUT = { x: 10, y: 9 }, HOUSE_Y = 11, FRUIT_T = { x: 10, y: 13 };
const PAC_START = { x: 10, y: 22 };
const $ = id => document.getElementById(id);
const cv = $('c'), ctx = cv.getContext('2d');

// ---------- state ----------
let ts = 16, dpr = 1, wallLayer = null, wallFlash = null;
let pellets, pelletsLeft, eaten, level, score, hi, lives, extraGiven;
let mode = 'title';            // title ready play eatfreeze dying levelwin over paused
let modeT = 0, prevMode = 'play';
let pac, ghosts, fruit, popups, particles;
let waveIdx, waveT, frightT, combo, clock = 0, releaseClock = 0, freezeT = 0, freezeGhost = null;
let wish = -1, soundOn = true, chompFlip = 0;
try { hi = +localStorage.getItem('neonNibbles.hi') || 0; soundOn = localStorage.getItem('neonNibbles.sound') !== 'off'; } catch (e) { hi = 0; }

const GDEF = [
  { name: 'Ember', color: '#ff4a3d', light: '#ff9a8f', corner: { x: 19, y: -3 }, slot: { x: 10, y: 9 }, delay: 0 },
  { name: 'Petal', color: '#ff7ad9', light: '#ffc2ee', corner: { x: 1, y: -3 }, slot: { x: 10, y: 11 }, delay: 2.2 },
  { name: 'Frost', color: '#35e6ff', light: '#b4f6ff', corner: { x: 20, y: ROWS + 1 }, slot: { x: 9, y: 11 }, delay: 6 },
  { name: 'Amber', color: '#ffa629', light: '#ffd79a', corner: { x: 0, y: ROWS + 1 }, slot: { x: 11, y: 11 }, delay: 10 },
];
const FRUITS = [['cherry', 100], ['berry', 300], ['orange', 500], ['apple', 700], ['melon', 1000]];
const WAVES = [['scatter', 7], ['chase', 20], ['scatter', 7], ['chase', 20], ['scatter', 5], ['chase', 20], ['scatter', 5], ['chase', Infinity]];

// ---------- maze helpers ----------
const ch = (c, r) => (r < 0 || r >= ROWS) ? '#' : GRID[r][((c % COLS) + COLS) % COLS];
const isWall = (c, r) => ch(c, r) === '#';
const openPac = (c, r) => { const t = ch(c, r); return t !== '#' && t !== 'h' && t !== '-'; };
const openGhost = (c, r) => { const t = ch(c, r); return t !== '#' && t !== 'h' && t !== '-'; };
// BFS distance to the door tile (used by eyes returning home)
const homeDist = (() => {
  const d = Array.from({ length: ROWS }, () => new Array(COLS).fill(999));
  const q = [[DOOR_OUT.x, DOOR_OUT.y]]; d[DOOR_OUT.y][DOOR_OUT.x] = 0;
  while (q.length) { const [c, r] = q.shift(); for (let k = 0; k < 4; k++) { const nc = (c + DX[k] + COLS) % COLS, nr = r + DY[k]; if (nr < 0 || nr >= ROWS || !openGhost(nc, nr) || d[nr][nc] < 999) continue; d[nr][nc] = d[r][c] + 1; q.push([nc, nr]); } }
  return d;
})();

// ---------- audio ----------
const Snd = {
  ctx: null,
  init() { if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; } try { const AC = window.AudioContext || window.webkitAudioContext; if (AC) { this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination); } } catch (e) {} },
  tone(f, d, type = 'square', vol = 0.07, f2 = null, delay = 0) {
    if (!soundOn || !this.ctx) return; const t0 = this.ctx.currentTime + delay + 0.005;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + d);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + d + 0.03);
  },
  chomp() { chompFlip ^= 1; this.tone(chompFlip ? 330 : 240, 0.07, 'triangle', 0.1, chompFlip ? 200 : 360); },
  power() { this.tone(200, 0.28, 'square', 0.07, 900); this.tone(900, 0.2, 'triangle', 0.05, 300, 0.26); },
  ghost() { this.tone(260, 0.22, 'sawtooth', 0.07, 1400); this.tone(700, 0.12, 'square', 0.04, 1800, 0.1); },
  fruit() { [660, 880, 1175].forEach((f, i) => this.tone(f, 0.1, 'triangle', 0.09, null, i * 0.07)); },
  start() { [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.16, 'square', 0.05, null, i * 0.13)); },
  win() { [523, 659, 784, 1047, 1319, 1047, 1319, 1568].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.09, null, i * 0.1)); },
  death() { for (let i = 0; i < 6; i++) this.tone(700 - i * 90, 0.2, 'sawtooth', 0.07, 420 - i * 60, i * 0.17); this.tone(120, 0.3, 'square', 0.08, 50, 1.1); },
  over() { [330, 262, 196, 147].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.09, null, i * 0.25)); },
  life() { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.09, null, i * 0.08)); },
};

// ---------- layout / baking ----------
function layout() {
  const st = $('stage'); const w = st.clientWidth, h = st.clientHeight;
  dpr = Math.min(window.devicePixelRatio || 1, 3);
  const t = Math.max(8, Math.floor(Math.min(w * dpr / COLS, h * dpr / ROWS)));
  ts = t; cv.width = ts * COLS; cv.height = ts * ROWS;
  cv.style.width = (ts * COLS / dpr) + 'px'; cv.style.height = (ts * ROWS / dpr) + 'px';
  wallLayer = bakeWalls('#3b82ff', '#7fd0ff'); wallFlash = bakeWalls('#ffffff', '#cfe6ff');
}
function bakeWalls(outer, inner) {
  const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height; const g = c.getContext('2d');
  const m = ts * 0.12, t = Math.max(1.5, ts * 0.085), gap = t;
  const wall = (cc, rr) => cc >= 0 && cc < COLS && rr >= 0 && rr < ROWS && GRID[rr][cc] === '#';
  function shape(inset, color, blur) {
    g.save(); g.fillStyle = color; if (blur) { g.shadowColor = outer; g.shadowBlur = blur; }
    g.beginPath();
    const R0 = ts * 0.3, rad = Math.max(0.5, R0 - (inset - m));
    for (let r = 0; r < ROWS; r++) for (let cc = 0; cc < COLS; cc++) {
      if (!wall(cc, r)) continue;
      const l = wall(cc - 1, r), rt = wall(cc + 1, r), u = wall(cc, r - 1), d = wall(cc, r + 1);
      const x0 = cc * ts + (l ? 0 : inset), x1 = (cc + 1) * ts - (rt ? 0 : inset), y0 = r * ts + (u ? 0 : inset), y1 = (r + 1) * ts - (d ? 0 : inset);
      const rr = k => k ? rad : 0;
      g.roundRect(x0, y0, x1 - x0, y1 - y0, [rr(!l && !u), rr(!rt && !u), rr(!rt && !d), rr(!l && !d)]);
    }
    g.fill(); g.restore();
  }
  shape(m, outer, ts * 0.45);
  shape(m + t, '#04061a');
  shape(m + t + gap, inner);
  shape(m + 2 * t + gap, '#04061a');
  // ghost-house door
  const gy = GATE.y * ts + ts * 0.5, gx = GATE.x * ts;
  g.fillStyle = '#ffb3f0'; g.shadowColor = '#ff7ad9'; g.shadowBlur = ts * 0.3;
  g.fillRect(gx - ts * 0.05, gy - ts * 0.09, ts * 1.1, ts * 0.18);
  return c;
}

// ---------- reset ----------
function newPellets() {
  pellets = GRID.map(row => [...row].map(x => x === '.' ? 1 : x === 'o' ? 2 : 0));
  pellets[FRUIT_T.y][FRUIT_T.x] = 0;
  pelletsLeft = 0; for (const r of pellets) for (const v of r) if (v) pelletsLeft++;
  eaten = 0;
}
function resetActors() {
  pac = { x: PAC_START.x, y: PAC_START.y, dir: 2, mouth: 0.1, mouthPh: 0, moving: false };
  ghosts = GDEF.map((d, i) => ({ i, def: d, x: d.slot.x, y: d.slot.y, dir: i === 0 ? 2 : 3, state: i === 0 ? 'normal' : 'house', fright: false, rev: false, script: null, phase: i * 1.3, delay: d.delay }));
  wish = -1; fruit = null; popups = []; particles = []; frightT = 0; combo = 0; waveIdx = 0; waveT = 0; releaseClock = 0; freezeT = 0;
}
function modeSet(m) { mode = m; modeT = 0; }
function newGame() {
  score = 0; lives = 3; level = 1; extraGiven = false;
  newPellets(); resetActors(); updateHud(); beginReady(true);
}
function beginReady(first) { modeSet('ready'); modeT = 0; readyLen = first ? 2.4 : 1.6; if (first) Snd.start(); }
let readyLen = 2.4;

// ---------- HUD ----------
const livesEl = $('lives');
const lifeIcons = [];
for (let i = 0; i < 5; i++) { const c = document.createElement('canvas'); c.width = c.height = 40; livesEl.appendChild(c); lifeIcons.push(c); drawNibbles(c.getContext('2d'), 20, 20, 17, 0, 0.55, 1); }
function updateHud() {
  $('score').textContent = score; $('hi').textContent = hi; $('level').textContent = level;
  lifeIcons.forEach((c, i) => { c.style.display = i < lives ? 'block' : 'none'; });
}
function setSoundUi() { const b = $('snd'); b.classList.toggle('on', soundOn); b.classList.toggle('off', !soundOn); $('sndtxt').textContent = soundOn ? 'SOUND ON' : 'SOUND OFF'; }
function addScore(n) { score += n; if (score > hi) { hi = score; try { localStorage.setItem('neonNibbles.hi', hi); } catch (e) {} } if (!extraGiven && score >= 10000) { extraGiven = true; lives = Math.min(5, lives + 1); Snd.life(); popup(pac.x, pac.y - 1, '1UP', '#9dff4a'); } updateHud(); }
function popup(x, y, text, color = '#fff') { popups.push({ x, y, text, color, t: 0 }); }

// ---------- movement core ----------
function tileOpenFor(e, c, r) { return e.isPac ? openPac(c, r) : openGhost(c, r); }
function moveEntity(e, dist, choose) {
  let guard = 0;
  while (dist > 1e-7 && guard++ < 8) {
    const cx = Math.round(e.x), cy = Math.round(e.y);
    const atC = Math.abs(e.x - cx) < 1e-5 && Math.abs(e.y - cy) < 1e-5;
    if (atC) {
      e.x = (cx + COLS) % COLS; e.y = cy;
      const nd = choose(e, e.x, e.y);
      if (nd < 0) { e.moving = false; return; }
      e.dir = nd;
    }
    if (e.dir < 0) return;
    let toNext;
    if (atC) toNext = 1; else {
      toNext = e.dir === 0 ? Math.ceil(e.x) - e.x : e.dir === 2 ? e.x - Math.floor(e.x) : e.dir === 1 ? Math.ceil(e.y) - e.y : e.y - Math.floor(e.y);
      if (toNext < 1e-6) toNext = 1;
    }
    const step = Math.min(dist, toNext);
    e.x += DX[e.dir] * step; e.y += DY[e.dir] * step; dist -= step; e.moving = true;
    if (e.dir === 2 && e.x <= -0.5) e.x += COLS; else if (e.dir === 0 && e.x >= COLS - 0.5) e.x -= COLS;
    if (Math.abs(e.x - Math.round(e.x)) < 1e-6) e.x = Math.round(e.x); if (Math.abs(e.y - Math.round(e.y)) < 1e-6) e.y = Math.round(e.y);
  }
}
function pacChoose(e, cx, cy) {
  if (wish >= 0 && openPac(cx + DX[wish], cy + DY[wish])) return wish;
  if (e.dir >= 0 && openPac(cx + DX[e.dir], cy + DY[e.dir])) return e.dir;
  return -1;
}
function updatePac(dt) {
  const lvl = Math.min(level - 1, 5);
  let sp = 7.4 * (1 + 0.02 * lvl) * (frightT > 0 ? 1.08 : 1);
  // instant reversal
  if (wish >= 0 && pac.dir >= 0 && wish === (pac.dir + 2) % 4 && pac.moving !== false) pac.dir = wish;
  // corner cutting: a turn pressed shortly after a junction still takes it
  if (wish >= 0 && pac.dir >= 0 && wish % 2 !== pac.dir % 2) {
    const cx = Math.round(pac.x), cy = Math.round(pac.y);
    const atC = Math.abs(pac.x - cx) < 1e-5 && Math.abs(pac.y - cy) < 1e-5;
    const off = (pac.x - cx) * DX[pac.dir] + (pac.y - cy) * DY[pac.dir];
    const aligned = Math.abs(pac.x - cx) < 1e-5 || Math.abs(pac.y - cy) < 1e-5;
    if (!atC && aligned && off > 0 && off <= 0.32 && openPac(cx + DX[wish], cy + DY[wish])) {
      pac.x = ((cx + DX[wish] * off) + COLS) % COLS; pac.y = cy + DY[wish] * off; pac.dir = wish;
    }
  }
  if (pac.dir >= 0) { const wasX = pac.x, wasY = pac.y; moveEntity(pac, sp * dt, pacChoose); pac.moving = Math.abs(pac.x - wasX) + Math.abs(pac.y - wasY) > 1e-6; }
  if (pac.moving) pac.mouthPh += dt * 15;
  // eat
  const tx = ((Math.round(pac.x) % COLS) + COLS) % COLS, ty = Math.round(pac.y);
  if (ty >= 0 && ty < ROWS && pellets[ty][tx]) {
    const v = pellets[ty][tx]; pellets[ty][tx] = 0; pelletsLeft--; eaten++;
    if (v === 1) { addScore(10); Snd.chomp(); } else { addScore(50); Snd.power(); startFright(); }
    if (eaten === 70 || eaten === 170) spawnFruit();
    if (pelletsLeft <= 0) { winLevel(); return; }
  }
  if (fruit && Math.hypot(pac.x - fruit.x, pac.y - fruit.y) < 0.7) { const v = FRUITS[Math.min(level - 1, FRUITS.length - 1)][1]; addScore(v); popup(fruit.x, fruit.y, String(v), '#ffd84a'); Snd.fruit(); fruit = null; }
}
function spawnFruit() { fruit = { x: FRUIT_T.x, y: FRUIT_T.y, t: 9.5, kind: FRUITS[Math.min(level - 1, FRUITS.length - 1)][0] }; }
function frightLen() { return Math.max(1.6, 6.5 - 1.0 * (level - 1)); }
function startFright() {
  frightT = frightLen(); combo = 0;
  for (const g of ghosts) if (g.state !== 'eaten') { g.fright = true; if (g.state === 'normal') g.rev = true; }
}

// ---------- ghosts ----------
function ghostSpeed(g) {
  if (g.state === 'eaten') return 15;
  if (g.state === 'house' || g.state === 'exit' || g.state === 'enter') return 4.2;
  let s = 6.6 * (1 + 0.03 * Math.min(level - 1, 5));
  if (g.fright) s = 3.9;
  if (Math.round(g.y) === TUNNEL_ROW && (g.x < 3.5 || g.x > COLS - 4.5)) s *= 0.55;
  return s;
}
function currentMode() { return WAVES[Math.min(waveIdx, WAVES.length - 1)][0]; }
function ghostTarget(g) {
  const mode_ = currentMode();
  if (mode_ === 'scatter') return g.def.corner;
  const px = Math.round(pac.x), py = Math.round(pac.y), dx = DX[pac.dir < 0 ? 2 : pac.dir], dy = DY[pac.dir < 0 ? 2 : pac.dir];
  switch (g.i) {
    case 0: return { x: px, y: py };
    case 1: return { x: px + dx * 4, y: py + dy * 4 };
    case 2: { const e = ghosts[0]; const ax = px + dx * 2, ay = py + dy * 2; return { x: ax + (ax - Math.round(e.x)), y: ay + (ay - Math.round(e.y)) }; }
    default: { const d = Math.hypot(g.x - pac.x, g.y - pac.y); return d > 7 ? { x: px, y: py } : g.def.corner; }
  }
}
function ghostChoose(g, cx, cy) {
  if (g.state === 'eaten') {
    if (cx === DOOR_OUT.x && cy === DOOR_OUT.y) { g.state = 'enter'; g.fright = false; g.script = [{ x: 10, y: HOUSE_Y }]; return -1; }
    let best = -1, bd = 1e9;
    for (let k = 0; k < 4; k++) { const nc = (cx + DX[k] + COLS) % COLS, nr = cy + DY[k]; if (nr < 0 || nr >= ROWS || !openGhost(nc, nr)) continue; const d = homeDist[nr][nc]; if (d < bd) { bd = d; best = k; } }
    return best;
  }
  const back = (g.dir + 2) % 4;
  if (g.rev) { g.rev = false; if (g.dir >= 0 && openGhost(cx + DX[back], cy + DY[back])) return back; }
  const opts = [];
  for (const k of [3, 2, 1, 0]) { if (k === back) continue; if (openGhost(cx + DX[k], cy + DY[k])) opts.push(k); }
  if (!opts.length) return openGhost(cx + DX[back], cy + DY[back]) ? back : -1;
  if (g.fright) return opts[Math.floor(Math.random() * opts.length)];
  const t = ghostTarget(g); let best = opts[0], bd = 1e9;
  for (const k of opts) { const d = (cx + DX[k] - t.x) ** 2 + (cy + DY[k] - t.y) ** 2; if (d < bd) { bd = d; best = k; } }
  return best;
}
function runScript(g, dist) {
  while (dist > 1e-7 && g.script && g.script.length) {
    const w = g.script[0], dx = w.x - g.x, dy = w.y - g.y, d = Math.hypot(dx, dy);
    if (d < 1e-6) { g.script.shift(); continue; }
    const st = Math.min(dist, d); g.x += dx / d * st; g.y += dy / d * st; dist -= st;
    if (Math.abs(dx) > Math.abs(dy)) g.dir = dx > 0 ? 0 : 2; else g.dir = dy > 0 ? 1 : 3;
    if (st >= d - 1e-9) { g.x = w.x; g.y = w.y; g.script.shift(); }
  }
  if (g.script && !g.script.length) {
    g.script = null;
    if (g.state === 'exit') { g.state = 'normal'; g.x = DOOR_OUT.x; g.y = DOOR_OUT.y; g.dir = 3; }
    else if (g.state === 'enter') { g.state = 'exit'; g.fright = false; g.script = [{ x: 10, y: HOUSE_Y }, { x: DOOR_OUT.x, y: DOOR_OUT.y }]; }
  }
}
function updateGhosts(dt) {
  releaseClock += dt;
  for (const g of ghosts) {
    g.phase += dt * 9;
    if (g.state === 'house') {
      g.y = g.def.slot.y + Math.sin(g.phase * 0.6) * 0.14; g.x = g.def.slot.x;
      const byDots = (g.i === 2 && eaten >= 22) || (g.i === 3 && eaten >= 55) || (g.i === 1 && eaten >= 8);
      if (releaseClock >= g.delay || byDots) { g.state = 'exit'; g.y = g.def.slot.y; g.script = [{ x: 10, y: HOUSE_Y }, { x: DOOR_OUT.x, y: DOOR_OUT.y }]; }
      continue;
    }
    const sp = ghostSpeed(g);
    if (g.script) { runScript(g, sp * dt); continue; }
    moveEntity(g, sp * dt, ghostChoose);
    if (g.script) runScript(g, 0);
  }
}
function checkCollisions() {
  for (const g of ghosts) {
    if (g.state === 'eaten' || g.state === 'house' && false) continue;
    if (g.state === 'enter') continue;
    if (Math.hypot(g.x - pac.x, g.y - pac.y) < 0.62) {
      if (g.fright) {
        g.fright = false; g.state = 'eaten'; g.rev = false; g.script = null;
        const v = 200 << Math.min(combo, 3); combo++; addScore(v); popup(g.x, g.y, String(v), '#6ff2ff'); Snd.ghost();
        freezeT = 0.55; freezeGhost = g; modeSet('eatfreeze');
        return;
      }
      killPac(); return;
    }
  }
}
function killPac() { modeSet('dying'); Snd.death(); frightT = 0; for (const g of ghosts) g.fright = false; }
function winLevel() { modeSet('levelwin'); Snd.win(); fruit = null; frightT = 0; for (const g of ghosts) g.fright = false; }

// ---------- main update ----------
function step(dt) {
  clock += dt; modeT += dt;
  if (mode === 'title') { for (const g of ghosts) { g.phase += dt * 9; if (g.state === 'house') g.y = g.def.slot.y + Math.sin(g.phase * 0.6) * 0.14; } return; }
  if (mode === 'ready') { for (const g of ghosts) g.phase += dt * 9; if (modeT >= readyLen) modeSet('play'); return; }
  if (mode === 'eatfreeze') { for (const p of popups) p.t += dt; popups = popups.filter(p => p.t < 1.0); if ((freezeT -= dt) <= 0) modeSet('play'); return; }
  if (mode === 'levelwin') { for (const g of ghosts) g.phase += dt * 9; if (modeT > 2.4) { level++; newPellets(); resetActors(); updateHud(); beginReady(false); } return; }
  if (mode === 'dying') {
    if (modeT > 0.7) for (const p of particles) { }
    if (modeT > 1.9 && !particles.length && !pac.burst) { pac.burst = true; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; particles.push({ x: pac.x, y: pac.y, vx: Math.cos(a) * 3.2, vy: Math.sin(a) * 3.2, t: 0 }); } }
    for (const p of particles) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.96; p.vy *= 0.96; }
    for (const p of popups) p.t += dt;
    if (modeT > 2.7) { pac.burst = false; particles = []; lives--; updateHud(); if (lives <= 0) { gameOver(); } else { const keepP = pellets; resetActorsKeep(); beginReady(false); } }
    return;
  }
  if (mode !== 'play') return;
  // timers
  if (frightT > 0) { frightT -= dt; if (frightT <= 0) { frightT = 0; for (const g of ghosts) g.fright = false; } }
  else { waveT += dt; const w = WAVES[Math.min(waveIdx, WAVES.length - 1)]; if (waveT >= w[1] && waveIdx < WAVES.length - 1) { waveIdx++; waveT = 0; for (const g of ghosts) if (g.state === 'normal') g.rev = true; } }
  if (fruit && (fruit.t -= dt) <= 0) fruit = null;
  for (const p of popups) p.t += dt; popups = popups.filter(p => p.t < 1.0);
  updatePac(dt);
  if (mode !== 'play') return;
  updateGhosts(dt);
  checkCollisions();
}
function resetActorsKeep() {
  const keepFruit = null;
  pac = { x: PAC_START.x, y: PAC_START.y, dir: 2, mouth: 0.1, mouthPh: 0, moving: false };
  ghosts = GDEF.map((d, i) => ({ i, def: d, x: d.slot.x, y: d.slot.y, dir: i === 0 ? 2 : 3, state: i === 0 ? 'normal' : 'house', fright: false, rev: false, script: null, phase: i * 1.3, delay: d.delay }));
  wish = -1; fruit = null; popups = []; particles = []; frightT = 0; combo = 0; waveIdx = 0; waveT = 0; releaseClock = 0;
}
function gameOver() {
  modeSet('over'); Snd.over();
  const ov = $('overlay'); ov.querySelector('.card').innerHTML = '<h1 class="small">GAME<br>OVER</h1><p class="tag">Score <b style="color:#fff">' + score + '</b><br>Best <b style="color:#ffd84a">' + hi + '</b></p><button id="startBtn" type="button" class="big">PLAY AGAIN</button>';
  ov.classList.add('show'); bindStart();
}

// ---------- drawing ----------
function drawNibbles(g, px, py, r, dir, mouth, alpha) {
  g.save(); g.translate(px, py); g.globalAlpha = alpha;
  g.rotate(dir * Math.PI / 2);
  const grad = g.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.05);
  grad.addColorStop(0, '#d6ff7a'); grad.addColorStop(0.55, '#8cf02a'); grad.addColorStop(1, '#4fb80c');
  g.fillStyle = grad; g.strokeStyle = '#1e5a00'; g.lineWidth = Math.max(1, r * 0.1);
  g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, mouth, Math.PI * 2 - mouth); g.closePath(); g.fill(); g.stroke();
  g.restore();
  // eye (kept upright regardless of heading)
  const ex = dir === 0 ? 0.1 : dir === 2 ? -0.1 : 0.42, ey = dir === 0 || dir === 2 ? -0.52 : (dir === 3 ? -0.18 : -0.3);
  g.save(); g.globalAlpha = alpha; g.fillStyle = '#10200a'; g.beginPath(); g.ellipse(px + ex * r, py + ey * r, r * 0.13, r * 0.19, 0, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(px + ex * r + r * 0.04, py + ey * r - r * 0.07, r * 0.05, 0, 7); g.fill(); g.restore();
}
function drawGizmo(g, px, py) {
  const w = ts * 0.9, h = ts * 0.88, x0 = px - w / 2, y0 = py - h / 2 - ts * 0.04;
  const fr = g.fright, flash = fr && frightT < 2 && Math.floor(frightT * 5) % 2 === 0;
  const eyesOnly = g.state === 'eaten' || g.state === 'enter';
  const dx = DX[g.dir < 0 ? 2 : g.dir], dy = DY[g.dir < 0 ? 2 : g.dir];
  if (!eyesOnly) {
    const base = fr ? (flash ? '#ffffff' : '#2a3dff') : g.def.color;
    ctx.save();
    ctx.fillStyle = base; ctx.strokeStyle = fr ? (flash ? '#ff4a3d' : '#a7b6ff') : 'rgba(0,0,0,.45)'; ctx.lineWidth = Math.max(1, ts * 0.05);
    // antenna
    ctx.beginPath(); ctx.moveTo(px, y0 + 1); ctx.lineTo(px, y0 - ts * 0.13); ctx.strokeStyle = base; ctx.lineWidth = Math.max(1.5, ts * 0.07); ctx.stroke();
    ctx.beginPath(); ctx.arc(px, y0 - ts * 0.15, ts * 0.075, 0, 7); ctx.fillStyle = fr ? '#ffd9c0' : g.def.light; ctx.fill();
    // body + walking feet
    ctx.fillStyle = base; ctx.strokeStyle = fr ? (flash ? '#ff4a3d' : '#a7b6ff') : 'rgba(0,0,0,.45)'; ctx.lineWidth = Math.max(1, ts * 0.05);
    ctx.beginPath(); ctx.roundRect(x0, y0, w, h * 0.78, [w * 0.36, w * 0.36, w * 0.06, w * 0.06]); ctx.fill(); ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const fh = h * 0.1 + h * 0.15 * (0.5 + 0.5 * Math.sin(g.phase + i * Math.PI));
      ctx.beginPath(); ctx.roundRect(x0 + i * w / 3 + w * 0.03, y0 + h * 0.7, w / 3 - w * 0.06, fh, [0, 0, w * 0.1, w * 0.1]); ctx.fill();
    }
    ctx.restore();
    // glossy highlight
    ctx.save(); ctx.globalAlpha = 0.3; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(px - w * 0.2, y0 + h * 0.14, w * 0.13, h * 0.06, -0.4, 0, 7); ctx.fill(); ctx.restore();
  }
  if (fr && !eyesOnly) {
    ctx.fillStyle = flash ? '#ff4a3d' : '#ffe7d0';
    ctx.beginPath(); ctx.arc(px - w * 0.2, y0 + h * 0.32, w * 0.075, 0, 7); ctx.arc(px + w * 0.2, y0 + h * 0.32, w * 0.075, 0, 7); ctx.fill();
    ctx.strokeStyle = flash ? '#ff4a3d' : '#ffe7d0'; ctx.lineWidth = Math.max(1.2, ts * 0.06); ctx.lineJoin = 'round'; ctx.beginPath();
    for (let i = 0; i <= 6; i++) { const X = px - w * 0.33 + i * w * 0.66 / 6, Y = y0 + h * 0.57 + (i % 2 ? -1 : 1) * h * 0.05; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.stroke();
  } else {
    const ey = y0 + h * 0.36 + dy * h * 0.03;
    for (const s of [-1, 1]) {
      const ex = px + s * w * 0.2 + dx * w * 0.04;
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(ex, ey, w * 0.15, h * 0.19, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#10155c'; ctx.beginPath(); ctx.arc(ex + dx * w * 0.075, ey + dy * h * 0.09, w * 0.085, 0, 7); ctx.fill();
    }
  }
}
function drawFruit(kind, px, py) {
  const r = ts * 0.34; ctx.save(); ctx.translate(px, py);
  const stem = (x0, y0, x1, y1, c = '#7ad34a') => { ctx.strokeStyle = c; ctx.lineWidth = Math.max(1.2, ts * 0.06); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
  const ball = (x, y, rr, c, hl = true) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, y, rr, 0, 7); ctx.fill(); if (hl) { ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.beginPath(); ctx.arc(x - rr * 0.35, y - rr * 0.35, rr * 0.25, 0, 7); ctx.fill(); } };
  if (kind === 'cherry') { stem(-r * 0.5, r * 0.3, r * 0.1, -r * 0.9); stem(r * 0.5, r * 0.4, r * 0.1, -r * 0.9); ball(-r * 0.5, r * 0.4, r * 0.55, '#ff2e4a'); ball(r * 0.5, r * 0.5, r * 0.55, '#e0143a'); }
  else if (kind === 'berry') { ctx.fillStyle = '#ff3b55'; ctx.beginPath(); ctx.moveTo(-r, -r * 0.4); ctx.quadraticCurveTo(0, -r * 0.9, r, -r * 0.4); ctx.quadraticCurveTo(r * 0.7, r * 0.8, 0, r * 1.05); ctx.quadraticCurveTo(-r * 0.7, r * 0.8, -r, -r * 0.4); ctx.fill(); ctx.fillStyle = '#ffe58a'; for (const [a, b] of [[-0.4, 0], [0.4, 0], [0, 0.45], [-0.2, -0.3], [0.25, -0.3]]) ctx.fillRect(a * r - 1, b * r - 1, Math.max(2, ts * 0.06), Math.max(2, ts * 0.06)); ctx.fillStyle = '#4fd33a'; ctx.beginPath(); ctx.ellipse(0, -r * 0.7, r * 0.55, r * 0.2, 0, 0, 7); ctx.fill(); }
  else if (kind === 'orange') { ball(0, r * 0.1, r * 0.95, '#ff9a1f'); ctx.fillStyle = '#4fd33a'; ctx.beginPath(); ctx.ellipse(r * 0.25, -r * 0.8, r * 0.4, r * 0.18, -0.5, 0, 7); ctx.fill(); }
  else if (kind === 'apple') { ball(0, r * 0.15, r * 0.95, '#ff3a2e'); stem(0, -r * 0.6, r * 0.2, -r * 1.1, '#7a4a1a'); ctx.fillStyle = '#4fd33a'; ctx.beginPath(); ctx.ellipse(r * 0.45, -r * 0.9, r * 0.35, r * 0.15, -0.4, 0, 7); ctx.fill(); }
  else { ball(0, 0, r * 1.0, '#53d36b'); ctx.strokeStyle = '#1f7a35'; ctx.lineWidth = Math.max(1, ts * 0.05); for (const a of [-0.5, 0, 0.5]) { ctx.beginPath(); ctx.ellipse(0, 0, r * (0.35 + Math.abs(a) * 0.4) * (a ? 1 : 0.4), r * 0.97, 0, 0, 7); ctx.stroke(); } }
  ctx.restore();
}
function drawText(text, x, y, size, fill, stroke = '#04061a') {
  ctx.save(); ctx.font = '900 ' + size + 'px "Trebuchet MS","Segoe UI",system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.28; ctx.strokeStyle = stroke; ctx.strokeText(text, x, y); ctx.fillStyle = fill; ctx.fillText(text, x, y); ctx.restore();
}
const P = v => (v + 0.5) * ts;
function render() {
  ctx.fillStyle = '#04061a'; ctx.fillRect(0, 0, cv.width, cv.height);
  const flashWin = mode === 'levelwin' && modeT > 0.6 && Math.floor((modeT - 0.6) * 4) % 2 === 0;
  ctx.drawImage(flashWin ? wallFlash : wallLayer, 0, 0);
  // pellets
  const pulse = 0.5 + 0.5 * Math.sin(clock * 7);
  if (pellets && !(mode === 'levelwin' && modeT > 0.6)) {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const v = pellets[r][c]; if (!v) continue;
      if (v === 1) { ctx.fillStyle = '#ffe9b0'; const s = ts * 0.2; ctx.beginPath(); ctx.arc(P(c), P(r), ts * 0.11, 0, 7); ctx.fill(); }
      else { ctx.save(); ctx.shadowColor = '#ffb84a'; ctx.shadowBlur = ts * 0.5; ctx.fillStyle = '#ffd36a'; ctx.beginPath(); ctx.arc(P(c), P(r), ts * (0.26 + 0.1 * pulse), 0, 7); ctx.fill(); ctx.fillStyle = '#fff6d6'; ctx.beginPath(); ctx.arc(P(c) - ts * 0.06, P(r) - ts * 0.06, ts * 0.09, 0, 7); ctx.fill(); ctx.restore(); }
    }
  }
  if (fruit) drawFruit(fruit.kind, P(fruit.x), P(fruit.y));
  // ghosts then pacman
  const showActors = mode !== 'levelwin' || modeT < 0.6;
  if (ghosts && showActors) {
    const hideGhosts = mode === 'dying' && modeT > 0.7;
    if (!hideGhosts) for (const g of ghosts) { if (mode === 'eatfreeze' && g === freezeGhost) continue; drawGizmo(g, P(g.x), P(g.y)); }
  }
  if (pac && mode !== 'title') {
    const r = ts * 0.46;
    if (mode === 'dying') {
      if (modeT <= 0.7) drawNibbles(ctx, P(pac.x), P(pac.y), r, pac.dir < 0 ? 2 : pac.dir, 0.5, 1);
      else if (modeT < 1.9) { const a = Math.min(Math.PI, (modeT - 0.7) / 1.2 * Math.PI); drawNibbles(ctx, P(pac.x), P(pac.y), r, 3, a, 1); }
      for (const p of particles) { ctx.fillStyle = '#b8ff4a'; ctx.globalAlpha = Math.max(0, 1 - p.t / 0.7); ctx.beginPath(); ctx.arc(P(p.x), P(p.y), ts * 0.12, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
    } else if (!(mode === 'eatfreeze')) {
      const m = pac.moving || mode === 'ready' ? 0.06 + 0.46 * Math.abs(Math.sin(pac.mouthPh)) : 0.12;
      drawNibbles(ctx, P(pac.x), P(pac.y), r, pac.dir < 0 ? 2 : pac.dir, mode === 'ready' ? 0.5 : m, 1);
    }
  }
  for (const p of popups || []) { const rise = p.t * 1.1; drawText(p.text, P(p.x), P(p.y - rise), ts * 0.78, p.color); }
  if (mode === 'ready') drawText('READY!', P(10), P(13), ts * 1.05, '#ffe36a');
  if (mode === 'paused') drawText('PAUSED', P(10), P(13), ts * 1.05, '#9fd0ff');
}

// ---------- input ----------
function setWish(d) { wish = d; if (mode === 'play' || mode === 'ready' || mode === 'eatfreeze') { if (pac && pac.dir < 0) pac.dir = d; } }
const KEYS = { ArrowRight: 0, ArrowDown: 1, ArrowLeft: 2, ArrowUp: 3, d: 0, s: 1, a: 2, w: 3, D: 0, S: 1, A: 2, W: 3 };
window.addEventListener('keydown', e => {
  if (e.key in KEYS) { e.preventDefault(); setWish(KEYS[e.key]); if (mode === 'title') startGame(); }
  else if (e.key === 'Enter' || e.key === ' ') { if (mode === 'title' || mode === 'over') { e.preventDefault(); startGame(); } else if (mode === 'paused') resume(); }
  else if (e.key === 'p' || e.key === 'P') { mode === 'paused' ? resume() : pause(); }
  else if (e.key === 'm' || e.key === 'M') toggleSound();
});
let sw = null;
document.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; sw = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
document.addEventListener('pointermove', e => {
  if (!sw || sw.id !== e.pointerId) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
  if (Math.hypot(dx, dy) >= 14) { setWish(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3)); sw.x = e.clientX; sw.y = e.clientY; }
});
const endSw = e => { if (sw && sw.id === e.pointerId) sw = null; };
document.addEventListener('pointerup', endSw); document.addEventListener('pointercancel', endSw);
document.querySelectorAll('.dp').forEach(b => {
  const d = +b.dataset.d;
  b.addEventListener('pointerdown', e => { e.preventDefault(); b.classList.add('down-state'); setWish(d); if (mode === 'title') startGame(); });
  const up = () => b.classList.remove('down-state');
  b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
});
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
function toggleSound() { soundOn = !soundOn; try { localStorage.setItem('neonNibbles.sound', soundOn ? 'on' : 'off'); } catch (e) {} setSoundUi(); if (soundOn) { Snd.init(); Snd.tone(660, 0.08, 'triangle', 0.08); } }
$('snd').addEventListener('click', toggleSound);
function startGame() { Snd.init(); $('overlay').classList.remove('show'); newGame(); }
function bindStart() { const b = $('startBtn'); if (b) b.addEventListener('click', startGame); }
bindStart();
function pause() { if (mode === 'play' || mode === 'ready') { prevMode = mode; modeSet('paused'); } }
function resume() { if (mode === 'paused') { const t = modeT; mode = prevMode; modeT = 0; } }
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('blur', pause);
window.addEventListener('resize', () => { layout(); });
window.addEventListener('orientationchange', () => setTimeout(layout, 200));
if (window.ResizeObserver) new ResizeObserver(() => layout()).observe($('stage'));
// tap canvas to resume from pause
$('stage').addEventListener('pointerdown', () => { if (mode === 'paused') resume(); });

// ---------- loop ----------
let last = performance.now(), acc = 0;
function frame(now) {
  let dt = (now - last) / 1000; last = now; if (dt > 0.1) dt = 0.1; acc += dt;
  const H = 1 / 120;
  if (mode !== 'paused') while (acc >= H) { step(H); acc -= H; } else { acc = 0; clock += dt; }
  render(); requestAnimationFrame(frame);
}
// init
setSoundUi(); newPellets(); resetActors(); updateHud(); layout();
requestAnimationFrame(frame);
})();
