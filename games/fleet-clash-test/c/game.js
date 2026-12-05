// Fleet Clash C — "Clash": both players plan at the same time, then everything happens at once.
// Each round: move each fighter 1 square (or stay) and pick 3 targets, then Lock. When both lock,
// moves happen, then all shots land together. Hit ships lose their engine for a round.
// Your fighters and your moves never leave your phone; only your target squares are sent.
import { createStage, makeGrid, makeMarkers, fighterShip, sinkShip, THREE } from '../shared/stage.js';
import { createSpaceAudio } from '../shared/sfx.js';
import { lobby, makeHud, presence, showEnd, voteRematch, maybeStartRematch, ui } from '../shared/lobby.js';
import { tapper, flashShip } from '../shared/common.js';
import { icon } from '../shared/icons.js';
import * as R from './rules.js';

const MODE = 'c', PLAN_SECS = 45, GAP = 4.1;
const audio = createSpaceAudio();
const canvas = document.getElementById('stage');
const stage = createStage(canvas);
const { scene } = stage;

// ---------- boards: foe space far (top of screen), my space near (bottom) ----------
const foe = makeGrid(R.N, R.N, 1, 0xff5a5a); foe.group.position.set(0, 0, -GAP);
const mine = makeGrid(R.N, R.N, 1, 0x4aa3ff); mine.group.position.set(0, 0, GAP);
scene.add(foe.group, mine.group); foe.group.updateMatrixWorld(true); mine.group.updateMatrixWorld(true);
const foeMk = makeMarkers(foe.group), myMk = makeMarkers(mine.group);
const view = (instant) => stage.frame(new THREE.Vector3(0, 0, 0.5), R.N + 1, 2 * GAP + R.N + 1.4, 0.5, instant);

// ---------- state ----------
let room, me, opp, bot = false, hud, pres;
let mirror = null, g = 0, mode = 'idle'; // idle · place · waitReady · plan · locked · reveal · over
let fleet = [], fr = 0;                   // my fleet and how many rounds it has been through
let moves = {}, shots = [], sel = null, applied = 0, busy = false, written = new Set(), endCard = null, planR = -1;
let timerEnd = 0;
const shipMesh = new Map(), spotted = [], aimRings = [], arrows = [];
const gd = () => (mirror && mirror['g' + g]) || {};
const key = () => (bot ? null : `fleetClash:${MODE}:${room.code}:${g}:${me}`);
const save = () => { const k = key(); if (k) localStorage.setItem(k, JSON.stringify({ fleet, fr, moves, planR })); };
const load = () => { const k = key(); try { return k ? JSON.parse(localStorage.getItem(k)) : null; } catch (e) { return null; } };

// ---------- my fighters ----------
function buildShips() {
  shipMesh.forEach((m) => mine.group.remove(m)); shipMesh.clear();
  for (const s of fleet) {
    const f = R.FLEET.find((x) => x.id === s.id), m = fighterShip('me', f.role);
    m.position.copy(mine.localPos(s.at)).setY(0.45); m.rotation.y = Math.PI / 2; // noses toward the foe (−Z)
    m.visible = s.hp > 0; mine.group.add(m); shipMesh.set(s.id, m);
  }
}
const target = (s) => (moves[s.id] !== undefined ? moves[s.id] : s.at);
stage.onFrame((dt) => {
  const t = performance.now() / 1000; let i = 0;
  shipMesh.forEach((m, id) => {
    const s = fleet.find((x) => x.id === id); i++;
    if (!s || s.hp <= 0 || m.userData.sinking) return;
    const goal = mine.localPos(target(s)).setY(0.45 + Math.sin(t * 2 + i) * 0.06);
    m.position.lerp(goal, 1 - Math.exp(-10 * dt));
    if (s.hp < R.HP && Math.random() < 0.15) { const p = m.getWorldPosition(new THREE.Vector3()); stage.smoke.spawn(p.x, p.y + 0.2, p.z, 0, 0.8, 0, 1, 0.15, 0.6, 0.12, 0.1, 0.1, 0.6, 0.6, -0.2); }
  });
  aimRings.forEach((r) => { r.rotation.z += dt * 2; });
    if (mode === 'plan' && timerEnd) {
    const left = Math.max(0, timerEnd - Date.now());
    timerBar.style.transform = `scaleX(${left / (PLAN_SECS * 1000)})`;
    timerBar.style.background = left < 10000 ? 'var(--foe)' : 'var(--gold)';
    if (left <= 0) autoLock();
  }
});

// ---------- UI ----------
const bar = ui.el('<div class="bar"></div>'); document.body.appendChild(bar);
const timerWrap = ui.el('<div style="position:fixed;left:12px;right:12px;top:calc(max(8px,env(safe-area-inset-top)) + 60px);height:6px;border-radius:3px;background:rgba(255,255,255,.12);z-index:5;overflow:hidden;display:none"><i style="display:block;height:100%;transform-origin:left;background:var(--gold)"></i></div>');
document.body.appendChild(timerWrap);
const timerBar = timerWrap.firstElementChild;
const tags = ui.el('<div></div>'); document.body.appendChild(tags);
function boardTags() {
  // small "Foe" / "You" tags beside each board (code-drawn chips that follow the 3D boards)
  const f = stage.toScreen(foe.cellPos(R.idx(0, 0))), m = stage.toScreen(mine.cellPos(R.idx(0, 0)));
  tags.innerHTML = `<span class="chip" style="position:fixed;left:10px;top:${f.y - 52}px;color:#ff8a8a;z-index:4">${icon('target', 14)}Foe</span><span class="chip" style="position:fixed;left:10px;top:${m.y - 52}px;color:#7ab8ff;z-index:4">${icon('ship', 14)}You</span>`;
}
function planBar() {
  const n = R.SHOTS;
  bar.innerHTML = `<div class="pips">${icon('crosshair', 16)}${Array.from({ length: n }, (_, i) => `<i class="pip ${i < shots.length ? 'on' : ''}"></i>`).join('')}</div><div class="pips">${icon('move', 16)}${fleet.filter((s) => s.hp > 0).map((s) => `<i class="pip ${moves[s.id] !== undefined && moves[s.id] !== s.at ? 'on' : ''}" style="${s.stun ? 'border-color:var(--foe)' : ''}"></i>`).join('')}</div><span class="grow"></span><button class="btn primary ${shots.length === n ? 'pulse' : ''}" id="bLock" ${shots.length ? '' : 'disabled'}>${icon('lock')}Lock</button>`;
  ui.$('#bLock', bar).onclick = lock;
}

// ---------- placement ----------
function paintMine() {
  mine.clearTiles(); arrows.splice(0).forEach((a) => mine.group.remove(a));
  if (mode === 'place' && sel) { const s = fleet.find((x) => x.id === sel); mine.setTile(s.at, 0x8a6a10); }
  if (mode === 'plan') {
    for (const s of fleet) if (s.hp > 0 && moves[s.id] !== undefined && moves[s.id] !== s.at) { mine.setTile(s.at, 0x1a2a40); mine.setTile(moves[s.id], 0x1f5a3a); }
    if (sel) {
      const s = fleet.find((x) => x.id === sel); const [x, y] = R.xy(s.at);
      for (const [dx, dy] of R.DIRS) {
        const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= R.N || b >= R.N) continue;
        const c = R.idx(a, b); if (!R.canMoveTo(fleet, s, c) || (dx || dy) && fleet.some((o) => o.id !== s.id && o.hp > 0 && target(o) === c)) continue;
        mine.setTile(c, dx || dy ? 0x2a7a4a : 0x8a6a10);
        if (dx || dy) { const ar = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 3), new THREE.MeshBasicMaterial({ color: 0x5cf08a })); ar.rotation.x = Math.PI / 2; ar.rotation.z = -Math.atan2(dx, dy) + Math.PI; ar.rotation.order = 'ZXY'; ar.position.copy(mine.localPos(c)).setY(0.2); mine.group.add(ar); arrows.push(ar); }
      }
    }
  }
  fleet.forEach((s) => { const m = shipMesh.get(s.id); if (m) m.scale.setScalar(s.id === sel ? 1.15 : 1); });
}
function enterPlace() {
  mode = 'place'; sel = null; view(); paintMine(); timerWrap.style.display = 'none';
  bar.innerHTML = `<button class="btn" id="bRnd">${icon('shuffle')}Mix</button><span class="grow"></span><button class="btn primary pulse" id="bReady">${icon('check')}Ready</button>`;
  ui.$('#bRnd', bar).onclick = () => { audio.click(); fleet = R.randomFleet(); buildShips(); save(); paintMine(); };
  ui.$('#bReady', bar).onclick = ready;
  hud.setTurn('wait', 'Hide ships', 'eye');
  if (!localStorage.getItem('fleetClash:hint:c')) setTimeout(() => { if (mode !== 'place') return; const p = stage.toScreen(mine.cellPos(fleet[0].at)); ui.hint('Tap a ship, then a square', p.x, p.y); }, 900);
}
function tapPlace(c) {
  ui.clearHint(); localStorage.setItem('fleetClash:hint:c', '1');
  const on = fleet.find((s) => s.at === c);
  if (on) { sel = on.id === sel ? null : on.id; audio.click(); paintMine(); return; }
  if (!sel) return;
  fleet.find((s) => s.id === sel).at = c; audio.click(); save(); paintMine();
}
async function ready() {
  if (mode !== 'place') return;
  audio.chime(); mode = 'waitReady'; sel = null; paintMine(); bar.innerHTML = ''; save();
  hud.setTurn('wait', 'Waiting…', 'clock');
  await room.patch(`g${g}/ready`, { [me]: true });
}

// ---------- planning ----------
function paintFoe() {
  foe.clearTiles(); aimRings.splice(0).forEach((r) => foe.group.remove(r));
  for (const c of shots) {
    foe.setTile(c, 0x7a6010);
    const r = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 4, 1), new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide }));
    r.rotation.x = -Math.PI / 2; r.position.copy(foe.localPos(c)).setY(0.12); foe.group.add(r); aimRings.push(r);
  }
}
function enterPlan(r) {
  if (planR === r && mode === 'plan') return;
  const fresh = planR !== r;
  planR = r; mode = 'plan'; sel = null;
  if (fresh) { moves = {}; shots = []; }
  timerEnd = Date.now() + PLAN_SECS * 1000; timerWrap.style.display = 'block';
  view(); paintMine(); paintFoe(); planBar(); boardTags();
  hud.setTurn('mine', 'Plan · R' + (r + 1), 'clock');
  if (fresh) { ui.banner('PLAN!', 'good', 'crosshair', 1000); audio.chime(); ui.vibrate([60, 40, 60]); }
  const stunned = fleet.filter((s) => s.hp > 0 && s.stun);
  if (stunned.length) setTimeout(() => ui.toast('Hit ships: engine down this round'), 1100);
  if (!localStorage.getItem('fleetClash:hint:c2')) setTimeout(() => { if (mode !== 'plan') return; const p = stage.toScreen(foe.cellPos(R.idx(2, 2))); ui.hint('Tap 3 targets · move your ships', p.x, p.y); }, 1300);
}
function tapMine(c) {
  const s = fleet.find((x) => x.hp > 0 && target(x) === c);
  if (s) {
    if (s.stun) { ui.toast('Engine down'); audio.miss(); return; }
    if (moves[s.id] !== undefined && moves[s.id] !== s.at && sel !== s.id) { delete moves[s.id]; }
    sel = sel === s.id ? null : s.id; audio.click(); paintMine(); planBar(); return;
  }
  if (!sel) return;
  const ship = fleet.find((x) => x.id === sel);
  const [x, y] = R.xy(ship.at), [a, b] = R.xy(c);
  if (Math.abs(x - a) + Math.abs(y - b) === 1 && R.canMoveTo(fleet, ship, c) && !fleet.some((o) => o.id !== ship.id && o.hp > 0 && target(o) === c)) { moves[ship.id] = c; sel = null; audio.click(); }
  else { mine.setTile(c, 0xaa1010); audio.miss(); setTimeout(paintMine, 200); return; }
  paintMine(); planBar();
}
function tapFoe(c) {
  ui.clearHint(); localStorage.setItem('fleetClash:hint:c2', '1');
  if (shots.includes(c)) shots = shots.filter((x) => x !== c);
  else { if (shots.length >= R.SHOTS) shots.shift(); shots.push(c); stage.ring(foe.cellPos(c), 0xffd23f, 0.8, 0.3); }
  audio.click(); paintFoe(); planBar();
}
function autoLock() {
  if (mode !== 'plan') return;
  while (shots.length < R.SHOTS) { const c = Math.floor(Math.random() * R.N * R.N); if (!shots.includes(c)) shots.push(c); }
  ui.toast('Time! Locked'); lock();
}
async function lock() {
  if (mode !== 'plan' || !shots.length) return;
  mode = 'locked'; sel = null; timerWrap.style.display = 'none'; ui.clearHint();
  audio.pew(); bar.innerHTML = ''; paintMine(); save();
  hud.setTurn('wait', 'Locked · waiting', 'lock');
  await room.put(`g${g}/pl/r${planR}/${me}`, { shots: shots.slice() });
}

// ---------- reveal ----------
const spot = (c) => {
  const m = fighterShip('foe', 'fighter'); m.position.copy(foe.localPos(c)).setY(0.45); m.rotation.y = -Math.PI / 2;
  m.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = 0.75; } });
  foe.group.add(m); spotted.push(m); return m;
};
async function applyRound(r, fast) {
  const rd = R.round(gd(), r), mineRs = rd.rs[me], foeRs = rd.rs[opp];
  // old info goes stale (ships move): clear last round's marks and ghosts
  foeMk.clear(); myMk.clear(); spotted.splice(0).forEach((m) => foe.group.remove(m)); foe.clearTiles(); aimRings.splice(0).forEach((x) => foe.group.remove(x));
  if (!fast) {
    mode = 'reveal'; bar.innerHTML = ''; hud.setTurn('foe', 'Reveal!', 'eye');
    ui.banner('REVEAL!', '', 'eye', 800); stage.flash('#9fd8ff', 0.3); audio.alarm(); await stage.wait(0.7);
  }
  // my shots → foe space, their shots → my space, all at once
  const impact = async (grid, mk, [c, v], i, mineSide) => {
    const p = grid.cellPos(c);
    if (!fast) {
      await stage.wait(i * 0.08); audio.pew();
      const from = mineSide ? new THREE.Vector3(0, 6, -GAP - 9) : new THREE.Vector3(0, 3, GAP + 2);
      await stage.bolt(from, p.clone().setY(0.45), mineSide ? 0xff6a4a : 0xffd23f, 0.6, 3);
    }
    if (v === 2) {
      mk.hit(grid.localPos(c));
      if (!mineSide) spot(c);
      if (!fast) {
        stage.explode(p.clone().setY(0.5), 1); stage.shake(0.4); audio.hit(); ui.vibrate(40);
        if (mineSide) { const s = fleet.find((x) => x.hp > 0 && x.at === c) || fleet.find((x) => x.at === c); if (s) flashShip(stage, shipMesh.get(s.id)); }
      }
    } else if (v === 1) { mk.warm(grid.localPos(c)); if (!fast) { stage.ring(p, 0xffa23a, 2.6, 0.8); audio.chime(); } }
    else { mk.miss(grid.localPos(c)); if (!fast) { stage.ring(p, 0x6fd3ff); stage.puff(p); audio.miss(); } }
  };
  await Promise.all([
    ...(foeRs?.cells || []).map((x, i) => impact(foe, foeMk, x, i, false)),
    ...(mineRs?.cells || []).map((x, i) => impact(mine, myMk, x, i, true)),
  ]);
  const myHits = (foeRs?.cells || []).filter((x) => x[1] === 2).length, theirHits = (mineRs?.cells || []).filter((x) => x[1] === 2).length;
  if (!fast && (myHits || theirHits)) ui.banner(myHits && theirHits ? 'TRADE!' : myHits ? 'HIT!' : 'OUCH!', myHits >= theirHits ? 'hit' : 'bad', 'flame', 900);
  const sinks = [];
  for (const s of foeRs?.sunk || []) {
    const m = spotted.find((x) => x.position.distanceTo(foe.localPos(s.at).setY(0.45)) < 0.1) || spot(s.at);
    if (fast) { m.visible = false; continue; }
    sinks.push((async () => { stage.explode(m.getWorldPosition(new THREE.Vector3()), 1.6); stage.shake(0.7); stage.flash('#ffb060', 0.45); audio.sink(); ui.banner('SUNK!', 'good', 'trophy', 1100); await sinkShip(stage, m, { depth: 0.5 }); m.visible = false; })());
  }
  for (const s of mineRs?.sunk || []) {
    const m = shipMesh.get(s.id); if (!m) continue;
    if (fast) { m.visible = false; continue; }
    m.userData.sinking = true;
    sinks.push((async () => { stage.explode(m.getWorldPosition(new THREE.Vector3()), 1.6); stage.shake(0.8); audio.sink(); ui.vibrate([90, 50, 160]); ui.banner('SHIP LOST', 'bad', 'skull', 1100); await sinkShip(stage, m, { depth: 0.5 }); m.visible = false; })());
  }
  await Promise.all(sinks);
  if (!fast) await stage.wait(0.6);
}

// ---------- round engine ----------
async function step() {
  if (busy || !mirror || mode === 'idle' || mode === 'place' || mode === 'over') return;
  const d = gd();
  if (!d.ready?.[me]) return;
  if (!d.ready?.[opp]) { hud.setTurn('wait', 'Foe hiding…', 'eye'); return; }
  const r = applied, rd = R.round(d, r);
  // both locked → my phone resolves the foe's shots against my fleet (after my own moves)
  if (rd.pl[me] && rd.pl[opp] && !rd.rs[me] && !written.has(r) && fr === r) {
    written.add(r);
    const out = R.resolveRound(fleet, moves, rd.pl[opp].shots);
    fleet = out.fleet; fr = r + 1; moves = {}; save();
    room.put(`g${g}/rs/r${r}/${me}`, out.rs);
  }
  if (rd.rs[me] && rd.rs[opp]) {
    busy = true;
    try { await applyRound(r, instantCatchUp); } finally { applied++; busy = false; }
    const end = rd.rs[me].dead || rd.rs[opp].dead;
    if (end) return gameOver(rd.rs[me].dead && rd.rs[opp].dead ? 'draw' : rd.rs[opp].dead ? 'win' : 'lose');
    return step();
  }
  instantCatchUp = false;
  if (!rd.pl[me]) enterPlan(r);
  else if (mode !== 'reveal') { mode = 'locked'; hud.setTurn('wait', rd.pl[opp] ? 'Revealing…' : 'Locked · waiting', 'lock'); }
}
let instantCatchUp = false;

function gameOver(result) {
  mode = 'over'; bar.innerHTML = ''; timerWrap.style.display = 'none'; tags.innerHTML = '';
  room.patch(`g${g}/reveal`, { [me]: fleet });
  const rounds = R.rounds(gd()), mine = rounds.flatMap((x) => x.rs[opp]?.cells || []);
  const hits = mine.filter((c) => c[1] === 2).length;
  hud.setTurn(result === 'win' ? 'mine' : result === 'lose' ? 'foe' : 'wait', result === 'win' ? 'Victory' : result === 'lose' ? 'Defeat' : 'Draw', result === 'win' ? 'trophy' : result === 'lose' ? 'skull' : 'flag');
  if (result === 'win') { audio.win(); ui.banner('VICTORY!', 'good', 'trophy', 1500); } else if (result === 'lose') { audio.lose(); ui.banner('FLEET LOST', 'bad', 'skull', 1500); } else ui.banner('DRAW!', '', 'flag', 1500);
  setTimeout(() => {
    endCard = showEnd({
      result,
      stats: [{ icon: 'clock', label: 'Rounds', value: rounds.length }, { icon: 'crosshair', label: 'Shots', value: mine.length }, { icon: 'flame', label: 'Hits', value: hits }, { icon: 'ship', label: 'Ships left', value: R.alive(fleet).length }],
      onRematch: () => voteRematch(room, me, g), onHome: () => { location.href = location.pathname; },
    });
  }, 1800);
}
let revealedG = -1;
function showReveal() {
  const rv = gd().reveal?.[opp]; if (!rv || mode !== 'over' || revealedG === g) return;
  revealedG = g; spotted.splice(0).forEach((m) => foe.group.remove(m));
  R.alive(rv).forEach((s) => spot(s.at));
}
function resetGame(newG) {
  g = newG; applied = 0; busy = false; written.clear(); planR = -1; moves = {}; shots = []; sel = null;
  if (endCard) { endCard.close(); endCard = null; }
  foeMk.clear(); myMk.clear(); foe.clearTiles(); mine.clearTiles(); spotted.splice(0).forEach((m) => foe.group.remove(m)); aimRings.splice(0).forEach((x) => foe.group.remove(x));
  const saved = load();
  if (gd().ready?.[me] && saved) { ({ fleet, fr, moves, planR } = saved); planR = -1; buildShips(); mode = 'waitReady'; instantCatchUp = true; view(); }
  else { fleet = R.randomFleet(); fr = 0; buildShips(); enterPlace(); }
}

// ---------- practice bot (p2 in the local room) ----------
const B = { g: 0, fleet: null, fr: 0, moves: {}, planned: new Set(), done: new Set() };
function botTick(m) {
  const bg = m.meta.g, d = m['g' + bg] || {};
  if (B.g !== bg) { Object.assign(B, { g: bg, fleet: R.randomFleet(), fr: 0, moves: {} }); B.planned.clear(); B.done.clear(); room.patch(`g${bg}/ready`, { p2: true }); }
  if (m.rm?.p1 === bg && m.rm?.p2 !== bg) voteRematch(room, 'p2', bg);
  if (!d.ready?.p1 || !d.ready?.p2) return;
  let r = 0; while (R.round(d, r).rs.p1 && R.round(d, r).rs.p2) r++;
  const rd = R.round(d, r);
  if ((R.round(d, r - 1).rs.p1?.dead) || (R.round(d, r - 1).rs.p2?.dead)) return;
  if (!rd.pl.p2 && !B.planned.has(r)) { B.planned.add(r); const plan = R.botPlan(d, 'p2', B.fleet, r); B.moves = plan.moves; setTimeout(() => room.put(`g${bg}/pl/r${r}/p2`, { shots: plan.shots }), 2500); }
  if (rd.pl.p1 && rd.pl.p2 && !rd.rs.p2 && !B.done.has(r) && B.fr === r) { B.done.add(r); const out = R.resolveRound(B.fleet, B.moves, rd.pl.p1.shots); B.fleet = out.fleet; B.fr = r + 1; room.put(`g${bg}/rs/r${r}/p2`, out.rs); }
}

// ---------- input ----------
tapper(canvas, (x, y) => {
  if (mode === 'place') { const hit = stage.pick(x, y, [mine.tiles]); if (hit) tapPlace(hit.instanceId); return; }
  if (mode !== 'plan') return;
  const hit = stage.pick(x, y, [mine.tiles, foe.tiles]);
  if (!hit) return;
  if (hit.object === mine.tiles) tapMine(hit.instanceId); else tapFoe(hit.instanceId);
});
addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { if (mode === 'plan') lock(); else if (mode === 'place') ready(); } });
addEventListener('resize', () => { if (mode === 'plan') setTimeout(boardTags, 400); });

// ---------- boot ----------
fleet = R.randomFleet(); buildShips();
let lobbyYaw = 0;
const spin = stage.onFrame((dt) => { lobbyYaw += dt * 0.15; stage.frame(new THREE.Vector3(0, 0, GAP), R.N + 2, R.N + 2, 0.9, true, lobbyYaw); });
hud = makeHud({ audio, onBack: () => { location.href = location.pathname; } }); hud.hide(true);
lobby({
  mode: MODE, name: 'CLASH', tagline: 'Plan together · Reveal at once', audio,
  rules: [{ icon: 'move', label: 'Move ships' }, { icon: 'crosshair', label: 'Pick 3 targets' }, { icon: 'lock', label: 'Lock' }, { icon: 'eye', label: 'All at once!' }],
}).then((r) => {
  ({ room, me, bot } = r); opp = me === 'p1' ? 'p2' : 'p1';
  spin(); view(true); hud.hide(false); hud.setRoom(r.code, bot);
  pres = presence(room, me, (on) => hud.setOnline(on));
  room.listen((m) => {
    mirror = m; if (!m || !m.meta) return;
    pres.check?.(m);
    if (m.meta.g !== g) resetGame(m.meta.g);
    maybeStartRematch(room, me, m);
    if (bot) botTick(m);
    showReveal();
    step();
  });
});
