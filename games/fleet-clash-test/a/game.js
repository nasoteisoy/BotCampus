// Fleet Clash A — "Salvo": hide 4 capital ships on an 8×8 grid, fire one shot per ship alive,
// each ship has a once-per-game power (Nova blast, Radar count, EMP). Online rooms or practice bot.
// Your board never leaves your phone: the other phone sends shots, your phone answers hit/miss.
import { createStage, makeGrid, makeMarkers, capitalShip, sinkShip, THREE, ease } from '../shared/stage.js';
import { createSpaceAudio } from '../shared/sfx.js';
import { lobby, makeHud, presence, showEnd, ui } from '../shared/lobby.js';
import { seqFlow } from '../shared/seqflow.js';
import { labelSprite, tapper, flashShip, miniMap } from '../shared/common.js';
import { icon } from '../shared/icons.js';
import * as R from './rules.js';

const MODE = 'a';
const audio = createSpaceAudio();
const canvas = document.getElementById('stage');
const stage = createStage(canvas);
const { scene } = stage;

// ---------- boards ----------
const foe = makeGrid(R.N, R.N, 1, 0xff5a5a);
const mine = makeGrid(R.N, R.N, 1, 0x4aa3ff);
mine.group.position.set(26, 0, 0);
scene.add(foe.group, mine.group);
foe.group.updateMatrixWorld(true); mine.group.updateMatrixWorld(true);
const foeMk = makeMarkers(foe.group), myMk = makeMarkers(mine.group);
const BOARD = { foe: { grid: foe, center: new THREE.Vector3(0, 0, 0.6) }, mine: { grid: mine, center: new THREE.Vector3(26, 0, 0.6) } };
const view = (which, instant) => stage.frame(BOARD[which].center, R.N + 0.6, R.N + 1.2, 0.62, instant);

// ---------- state ----------
let room, me, opp, bot = false, hud, pres, flow;
let mode = 'idle';            // idle · place · waitReady · aim · fired · foeTurn · over
let myShips = [], sel = null; // my hidden fleet (shared with the turn engine) and the ship being moved
let plan = { shots: [], power: null }, armed = null, endCard = null;
const myShipMesh = new Map();
const temp = [];              // per-game scene objects to clear (wrecks, labels)
const aimRings = [];

const gd = () => (flow ? flow.gd() : {});
const hist = () => (flow ? flow.hist() : []);
const addTemp = (o, parent = scene) => { parent.add(o); temp.push([o, parent]); return o; };

// ---------- my ships ----------
function shipCenter(s) { const a = mine.localPos(R.idx(s.x, s.y)), b = mine.localPos(R.cellsOf(s).at(-1)); return a.add(b).multiplyScalar(0.5); }
function buildMyShips() {
  myShipMesh.forEach((m) => mine.group.remove(m)); myShipMesh.clear();
  for (const s of myShips) {
    const f = R.FLEET.find((x) => x.id === s.id);
    const m = capitalShip(s.len, 'me', 1, f.hull);
    m.position.copy(shipCenter(s)).setY(0.4); m.rotation.y = s.dir === 'h' ? 0 : -Math.PI / 2;
    mine.group.add(m); myShipMesh.set(s.id, m);
  }
}
const embers = []; // world positions of hit squares that keep smouldering
stage.onFrame(() => { for (const p of embers) if (Math.random() < 0.06) stage.fx.spawn(p.x + (Math.random() - 0.5) * 0.3, p.y + 0.55, p.z, 0, 0.8 + Math.random(), 0, 0.6, 0.22, 0.04, 1, 0.55, 0.15, 0.9, 0.5, 0); });
stage.onFrame((dt) => { const t = performance.now() / 1000; let i = 0; myShipMesh.forEach((m) => { if (!m.userData.sunk) m.position.y = 0.4 + Math.sin(t * 1.6 + i++) * 0.06; }); aimRings.forEach((r) => { r.rotation.z += dt * 2; }); });

// ---------- UI ----------
const bar = ui.el('<div class="bar"></div>'); document.body.appendChild(bar);
const tip = ui.el('<div class="tip hide"></div>'); document.body.appendChild(tip);
const mini = miniMap(document.body, R.N); mini.show(false);
let tipTimer;
const showTip = (ic, text) => { tip.innerHTML = icon(ic, 18) + text; tip.classList.remove('hide'); clearTimeout(tipTimer); tipTimer = setTimeout(() => tip.classList.add('hide'), 2600); };

function drawMini() {
  const H = hist();
  if (mode === 'aim' || mode === 'fired') {
    const hist = H; const occ = new Map(); myShips.forEach((s) => R.cellsOf(s).forEach((c) => occ.set(c, s)));
    const hit = new Set(hist.filter((h) => h.by === opp && h.rs).flatMap((h) => h.rs.cells.filter((c) => c[1]).map((c) => c[0])));
    const missed = new Set(hist.filter((h) => h.by === opp && h.rs).flatMap((h) => h.rs.cells.filter((c) => !c[1]).map((c) => c[0])));
    mini.draw(icon('ship', 14) + ' You', '#4aa3ff', (x, y) => { const c = R.idx(x, y); return { fill: occ.has(c) ? '#2f80ed' : undefined, x: hit.has(c) ? '#ff5a2a' : null, dot: missed.has(c) ? 'rgba(111,211,255,.6)' : null }; });
  } else {
    const known = R.knownOf(H, me);
    mini.draw(icon('target', 14) + ' Foe', '#ff7a7a', (x, y) => { const v = known.get(R.idx(x, y)); return { fill: v === 1 ? '#ff5a2a' : undefined, dot: v === 0 ? 'rgba(111,211,255,.7)' : null }; });
  }
}

function placeBar() {
  bar.innerHTML = `<button class="btn" id="bRot">${icon('rotate')}Turn</button><button class="btn" id="bRnd">${icon('shuffle')}Mix</button><span class="grow"></span><button class="btn primary pulse" id="bReady">${icon('check')}Ready</button>`;
  ui.$('#bRot', bar).onclick = rotateSel;
  ui.$('#bRnd', bar).onclick = () => { audio.click(); myShips.splice(0, myShips.length, ...R.randomFleet()); sel = null; buildMyShips(); flow.save(); paintPlace(); };
  ui.$('#bReady', bar).onclick = ready;
}
function aimBar(hist) {
  const shots = R.shotsFor(hist, me), left = R.powersLeft(hist, me);
  const pBtns = Object.entries(R.POWERS).map(([k, p]) => `<button class="btn ${left.includes(k) ? '' : 'off'} ${plan.power?.kind === k || armed === k ? 'sel' : ''}" data-p="${k}">${icon(p.icon)}${p.label}</button>`).join('');
  const used = plan.shots.length + (plan.power ? 1 : 0);
  const empHit = (() => { const last = [...hist].reverse().find((h) => h.by === opp); return last && last.mv.power?.kind === 'emp'; })();
  bar.innerHTML = `${pBtns}<span class="grow"></span><div class="pips">${empHit ? icon('zap', 16) : ''}${Array.from({ length: shots }, (_, i) => `<i class="pip ${i < used ? 'on' : ''}"></i>`).join('')}</div><button class="btn primary ${used === shots ? 'pulse' : ''}" id="bFire" ${used ? '' : 'disabled'}>${icon('crosshair')}Fire</button>`;
  bar.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => pickPower(b.dataset.p, hist); });
  ui.$('#bFire', bar).onclick = fire;
}

// ---------- placement ----------
function paintPlace() {
  mine.clearTiles();
  if (sel) { const s = myShips.find((x) => x.id === sel); R.cellsOf(s).forEach((c) => mine.setTile(c, 0x8a6a10)); }
  myShipMesh.forEach((m, id) => m.scale.setScalar(id === sel ? 1.08 : 1));
}
function moveShip(s, to) {
  const m = myShipMesh.get(s.id), from = m.position.clone(), c = shipCenter(to).setY(0.4), r0 = m.rotation.y, r1 = to.dir === 'h' ? 0 : -Math.PI / 2;
  Object.assign(s, to);
  stage.tween(0.22, (t) => { m.position.lerpVectors(from, c, t); m.rotation.y = r0 + (r1 - r0) * t; }, { ease: ease.back });
  audio.click(); flow.save(); paintPlace();
}
function rotateSel() {
  const s = myShips.find((x) => x.id === sel) || myShips[0]; sel = s.id;
  const to = { ...s, dir: s.dir === 'h' ? 'v' : 'h' };
  for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-2, 0], [0, -2], [-3, 0], [0, -3]]) { const t = { ...to, x: to.x + dx, y: to.y + dy }; if (R.fits(myShips, t)) return moveShip(s, t); }
  badTile(R.idx(s.x, s.y));
}
function badTile(c) { mine.setTile(c, 0xaa1010); audio.miss(); setTimeout(paintPlace, 250); }
function enterPlace() {
  mode = 'place'; sel = null; view('mine'); placeBar(); paintPlace(); mini.show(false);
  hud.setTurn('wait', 'Hide ships', 'eye');
  if (!localStorage.getItem('fleetClash:hint:a')) setTimeout(() => { if (mode !== 'place') return; const p = stage.toScreen(myShipMesh.get(myShips[0].id).getWorldPosition(new THREE.Vector3())); ui.hint('Tap a ship, then a square', p.x, p.y); }, 900);
}
function tapPlace(c) {
  ui.clearHint(); localStorage.setItem('fleetClash:hint:a', '1');
  const on = myShips.find((s) => R.cellsOf(s).includes(c));
  if (on && on.id !== sel) { sel = on.id; audio.click(); paintPlace(); return; }
  if (on && on.id === sel) { rotateSel(); return; }
  if (!sel) return;
  const s = myShips.find((x) => x.id === sel), [x, y] = R.xy(c), to = { ...s, x, y };
  if (R.fits(myShips, to)) moveShip(s, to); else badTile(c);
}
async function ready() {
  if (mode !== 'place') return;
  audio.chime(); mode = 'waitReady'; sel = null; paintPlace(); bar.innerHTML = '';
  hud.setTurn('wait', 'Waiting…', 'clock');
  await flow.ready();
  flow.step();
}

// ---------- aiming ----------
function paintFoe() {
  const H = hist(), known = R.knownOf(H, me);
  foe.clearTiles();
  H.filter((h) => h.by === me && h.rs?.radar).forEach((h) => R.areaCells(h.rs.radar.at).forEach((c) => foe.setTile(c, h.rs.radar.count ? 0x5a4410 : 0x123040)));
  known.forEach((v, c) => foe.setTile(c, v ? 0x5a1408 : 0x0d2a3a));
  aimRings.splice(0).forEach((r) => foe.group.remove(r));
  const ring = (c, color) => { const r = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 4, 1), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })); r.rotation.x = -Math.PI / 2; r.position.copy(foe.localPos(c)).setY(0.12); foe.group.add(r); aimRings.push(r); };
  plan.shots.forEach((c) => { ring(c, 0xffd23f); foe.setTile(c, 0x7a6010); });
  if (plan.power?.kind === 'nova') R.novaCells(plan.power.at).forEach((c) => { foe.setTile(c, 0x8a3a10); ring(c, 0xff8a3a); });
  if (plan.power?.kind === 'radar') R.areaCells(plan.power.at).forEach((c) => foe.setTile(c, 0x2a6a40));
}
function pickPower(k, hist) {
  audio.click();
  if (plan.power?.kind === k) { plan.power = null; armed = null; }
  else if (k === 'emp') { plan.power = { kind: 'emp', at: 0 }; armed = null; trimPlan(hist); showTip('zap', R.POWERS.emp.tip); }
  else { armed = armed === k ? null : k; if (armed) showTip(R.POWERS[k].icon, R.POWERS[k].tip + ' — tap a square'); }
  paintFoe(); aimBar(hist);
}
function trimPlan(hist) { const max = R.shotsFor(hist, me) - (plan.power ? 1 : 0); while (plan.shots.length > max) plan.shots.shift(); }
function tapAim(c) {
  ui.clearHint(); localStorage.setItem('fleetClash:hint:a2', '1');
  const H = hist(), known = R.knownOf(H, me), shots = R.shotsFor(H, me);
  if (armed) { plan.power = { kind: armed, at: c }; armed = null; trimPlan(H); audio.click(); }
  else if (plan.shots.includes(c)) { plan.shots = plan.shots.filter((x) => x !== c); audio.click(); }
  else if (known.has(c)) { foe.setTile(c, 0xaa1010); audio.miss(); setTimeout(paintFoe, 200); return; }
  else { if (plan.shots.length + (plan.power ? 1 : 0) >= shots) { if (!plan.shots.length) { plan.power = null; } else plan.shots.shift(); } plan.shots.push(c); audio.click(); stage.ring(foe.cellPos(c), 0xffd23f, 0.8, 0.3); }
  paintFoe(); aimBar(H);
}
async function fire() {
  if (mode !== 'aim') return;
  if (!plan.shots.length && !plan.power) return;
  mode = 'fired'; bar.innerHTML = ''; audio.pew(); ui.clearHint();
  hud.setTurn('wait', 'Firing…', 'crosshair');
  const mv = { shots: plan.shots.slice() };
  if (plan.power) mv.power = { kind: plan.power.kind, at: plan.power.at };
  plan = { shots: [], power: null }; paintFoe();
  await flow.fire(mv);
}

// ---------- results ----------
const launchFrom = (which) => (which === 'foe' ? new THREE.Vector3(0, 3, 9) : new THREE.Vector3(26, 6, -9));
async function applyResult(h) {
  const attack = h.by === me, which = attack ? 'foe' : 'mine', grid = BOARD[which].grid, mk = attack ? foeMk : myMk, rs = h.rs;
  const fast = instant;  // catching up after a reload: no animation
  if (!fast) {
    view(which);
    if (!attack) { hud.setTurn('foe', 'Incoming!', 'flame'); ui.banner('INCOMING!', 'bad', 'flame', 900); audio.alarm(); ui.vibrate(80); await stage.wait(0.9); }
    else await stage.wait(0.35);
    if (rs.emp) { stage.flash('#7fd8ff', 0.35); ui.banner('EMP!', attack ? 'good' : 'bad', 'zap', 900); audio.alarm(); await stage.wait(0.6); }
  }
  // impacts, staggered
  const jobs = rs.cells.map(([c, hit], i) => (async () => {
    const p = grid.cellPos(c);
    if (!fast) { await stage.wait(i * 0.16); audio.pew(); await stage.bolt(launchFrom(which), p.clone().setY(0.4), attack ? 0xffd23f : 0xff6a4a, 0.5, 2.5); }
    if (hit) {
      mk.hit(grid.localPos(c)); grid.setTile(c, 0x5a1408); embers.push(p.clone());
      if (!fast) {
        stage.explode(p.clone().setY(0.5), 1); stage.shake(0.35); audio.hit(); ui.vibrate(40);
        if (!attack) { const s = myShips.find((x) => R.cellsOf(x).includes(c)); if (s) flashShip(stage, myShipMesh.get(s.id)); }
      }
    } else {
      mk.miss(grid.localPos(c)); grid.setTile(c, 0x0d2a3a);
      if (!fast) { stage.ring(p, 0x6fd3ff); stage.puff(p); audio.miss(); }
    }
  })());
  await Promise.all(jobs);
  if (!fast && rs.cells.some((c) => c[1])) ui.banner(rs.cells.filter((c) => c[1]).length > 1 ? 'HITS ×' + rs.cells.filter((c) => c[1]).length : 'HIT!', 'hit', 'flame', 800);
  if (rs.radar) {
    const lab = labelSprite(String(rs.radar.count), rs.radar.count ? '#ffd23f' : '#6fd3ff', 1.3);
    lab.position.copy(grid.localPos(rs.radar.at)).setY(1.4); addTemp(lab, grid.group);
    R.areaCells(rs.radar.at).forEach((c) => { if (!grid.tileColor(c)) grid.setTile(c, rs.radar.count ? 0x5a4410 : 0x123040); });
    if (!fast) { stage.ring(grid.cellPos(rs.radar.at), 0x5cf08a, 4, 1); audio.chime(); await stage.wait(0.6); }
  }
  for (const s of rs.sunk || []) {
    let ship;
    if (attack) {
      const f = R.FLEET.find((x) => x.id === s.id);
      ship = capitalShip(s.len, 'foe', 1, f.hull);
      const a = foe.localPos(R.idx(s.x, s.y)), b = foe.localPos(R.cellsOf(s).at(-1));
      ship.position.copy(a.add(b).multiplyScalar(0.5)).setY(0.4); ship.rotation.y = s.dir === 'h' ? 0 : -Math.PI / 2;
      addTemp(ship, foe.group);
    } else { ship = myShipMesh.get(s.id); ship.userData.sunk = true; }
    if (fast) { ship.rotation.z = 0.4; ship.position.y = 0.1; ship.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color?.multiplyScalar(0.25); } }); continue; }
    if (attack) { ship.scale.setScalar(0.01); await stage.tween(0.3, (t) => ship.scale.setScalar(t), { ease: ease.back }); }
    stage.explode(ship.getWorldPosition(new THREE.Vector3()).setY(0.7), 2); stage.shake(0.75); stage.flash('#ffb060', 0.5); audio.sink(); ui.vibrate([90, 50, 160]);
    ui.banner(attack ? 'SUNK!' : 'SHIP LOST', attack ? 'good' : 'bad', attack ? 'trophy' : 'skull', 1200);
    await sinkShip(stage, ship);
  }
  if (!fast) await stage.wait(0.5);
}

// ---------- turn flow (hooks for the shared engine) ----------
function enterAim(h, fresh, instant) {
  if (mode === 'aim' && !fresh) return;
  mode = 'aim'; plan = { shots: [], power: null }; armed = null;
  view('foe'); paintFoe(); aimBar(h); mini.show(true); drawMini();
  hud.setTurn('mine', 'Your turn', 'crosshair');
  if (fresh && !instant) { ui.banner('YOUR TURN', 'good', 'crosshair', 1100); audio.chime(); ui.vibrate([60, 40, 60]); }
  if (!localStorage.getItem('fleetClash:hint:a2')) setTimeout(() => { if (mode !== 'aim') return; const p = stage.toScreen(foe.cellPos(R.idx(3, 3))); ui.hint('Tap squares, then Fire', p.x, p.y); }, 1200);
}
function enterFoeTurn() {
  if (mode === 'foeTurn') return;
  mode = 'foeTurn'; bar.innerHTML = ''; view('mine'); mini.show(true); drawMini();
  hud.setTurn('foe', 'Foe aiming…', 'clock');
}
function gameOver(won, h) {
  mode = 'over'; bar.innerHTML = ''; mini.show(false);
  const mineShots = h.filter((x) => x.by === me && x.rs).flatMap((x) => x.rs.cells), hits = mineShots.filter((c) => c[1]).length;
  hud.setTurn(won ? 'mine' : 'foe', won ? 'Victory' : 'Defeat', won ? 'trophy' : 'skull');
  if (won) { audio.win(); ui.banner('VICTORY!', 'good', 'trophy', 1500); } else { audio.lose(); ui.banner('FLEET LOST', 'bad', 'skull', 1500); view('foe'); }
  setTimeout(() => {
    endCard = showEnd({
      result: won ? 'win' : 'lose',
      stats: [
        { icon: 'crosshair', label: 'Shots', value: mineShots.length },
        { icon: 'flame', label: 'Hits', value: hits },
        { icon: 'target', label: 'Aim', value: (mineShots.length ? Math.round((100 * hits) / mineShots.length) : 0) + '%' },
        { icon: 'ship', label: 'Ships left', value: R.FLEET.length - R.sunkOf(h, me).length },
      ],
      onRematch: () => flow.rematch(),
      onHome: () => { location.href = location.pathname; },
    });
  }, 1800);
}
// after the game both phones publish their fleet, so the loser sees where the survivors hid
let revealedG = -1;
function showReveal() {
  const rv = gd().reveal?.[opp]; if (!rv || mode !== 'over' || revealedG === flow.S.g) return;
  revealedG = flow.S.g;
  const sunkIds = new Set(R.sunkOf(hist(), opp).map((s) => s.id));
  rv.filter((s) => !sunkIds.has(s.id)).forEach((s) => {
    const f = R.FLEET.find((x) => x.id === s.id), ship = capitalShip(s.len, 'foe', 1, f.hull);
    const a = foe.localPos(R.idx(s.x, s.y)), b = foe.localPos(R.cellsOf(s).at(-1));
    ship.position.copy(a.add(b).multiplyScalar(0.5)).setY(0.4); ship.rotation.y = s.dir === 'h' ? 0 : -Math.PI / 2;
    addTemp(ship, foe.group);
  });
}
function resetVisuals() {
  plan = { shots: [], power: null }; armed = null; mode = 'waitReady';
  if (endCard) { endCard.close(); endCard = null; }
  temp.splice(0).forEach(([o, p]) => p.remove(o));
  foeMk.clear(); myMk.clear(); embers.length = 0; foe.clearTiles(); mine.clearTiles(); paintFoe();
}
let instant = false;
const hooks = {
  reset: resetVisuals,
  ships: (s) => { myShips = s; buildMyShips(); },
  place: enterPlace,
  waitFoeReady: () => { hud.setTurn('wait', 'Foe hiding…', 'eye'); view('mine'); },
  applyResult: async (h, inst) => { instant = inst; try { await applyResult(h); } finally { instant = false; drawMini(); } },
  aim: enterAim,
  foeTurn: enterFoeTurn,
  over: gameOver,
};

// ---------- input ----------
tapper(canvas, (x, y) => {
  if (mode === 'place') { const hit = stage.pick(x, y, [mine.tiles]); if (hit) tapPlace(hit.instanceId); }
  else if (mode === 'aim') { const hit = stage.pick(x, y, [foe.tiles]); if (hit) tapAim(hit.instanceId); }
});
addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { if (mode === 'aim') fire(); else if (mode === 'place') ready(); }
  if (e.key === 'r' || e.key === 'R') { if (mode === 'place') rotateSel(); }
});

// ---------- boot ----------
myShips = R.randomFleet(); buildMyShips();
let lobbyYaw = 0;
const spin = stage.onFrame((dt) => { lobbyYaw += dt * 0.15; stage.frame(BOARD.mine.center, R.N + 2, R.N + 2, 0.9, true, lobbyYaw); });
hud = makeHud({ audio, onBack: () => { location.href = location.pathname; } }); hud.hide(true);
lobby({
  mode: MODE, name: 'SALVO', tagline: 'Hide · Fire · Sink', audio,
  rules: [{ icon: 'eye', label: 'Hide ships' }, { icon: 'crosshair', label: '1 shot per ship' }, { icon: 'zap', label: 'Use powers' }, { icon: 'trophy', label: 'Sink all' }],
}).then((r) => {
  ({ room, me, bot } = r); opp = me === 'p1' ? 'p2' : 'p1';
  spin(); hud.hide(false); hud.setRoom(r.code, bot);
  flow = seqFlow({ R, modeKey: MODE, room, me, bot, hooks });
  pres = presence(room, me, (on) => hud.setOnline(on));
  room.listen((m) => { if (!m || !m.meta) return; pres.check?.(m); flow.onMirror(m); showReveal(); });
});
