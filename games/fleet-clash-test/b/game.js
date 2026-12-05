// Fleet Clash B — "Cube": hide 3 ships inside a 4×4×4 cube of space (4 stacked layers). Ships can lie
// flat or stand up through layers. Pick a layer, fire 2 shots; misses next to a ship glow warm.
// Sonar (once) counts ship parts on one layer. Your cube never leaves your phone.
import { createStage, makeGrid, capitalShip, sinkShip, THREE, ease } from '../shared/stage.js';
import { createSpaceAudio } from '../shared/sfx.js';
import { lobby, makeHud, presence, showEnd, ui } from '../shared/lobby.js';
import { seqFlow } from '../shared/seqflow.js';
import { labelSprite, tapper, flashShip, miniMap } from '../shared/common.js';
import { icon } from '../shared/icons.js';
import * as R from './rules.js';

const MODE = 'b', D = 1.12, S = R.S, HALF = ((S - 1) * D) / 2;
const audio = createSpaceAudio();
const canvas = document.getElementById('stage');
const stage = createStage(canvas);
const { scene } = stage;

// ---------- cubes ----------
const local = (c) => { const [x, y, z] = R.xyz(c); return new THREE.Vector3(x * D - HALF, y * D - HALF, z * D - HALF); };
function makeCube(tint, at) {
  const group = new THREE.Group(); group.position.copy(at); scene.add(group);
  // faint cell frames for the whole cube (one draw call)
  const box = new THREE.EdgesGeometry(new THREE.BoxGeometry(D * 0.86, D * 0.86, D * 0.86)), pts = [];
  const bp = box.attributes.position.array;
  for (let c = 0; c < R.CELLS; c++) { const p = local(c); for (let i = 0; i < bp.length; i += 3) pts.push(bp[i] + p.x, bp[i + 1] + p.y, bp[i + 2] + p.z); }
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const frames = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: tint, transparent: true, opacity: 0.16, depthWrite: false }));
  group.add(frames);
  // the active layer plate (tap target)
  const plate = makeGrid(S, S, D, tint); plate.tiles.material.opacity = 0.38; plate.tiles.material.depthWrite = false; group.add(plate.group);
  const rim = plate.frame; rim.material.transparent = true; rim.material.opacity = 0.35; rim.material.depthWrite = false; rim.scale.y = 0.4;
  // markers: hit cubes, warm orbs, cold dots
  const mk = (geo, mat) => { const im = new THREE.InstancedMesh(geo, mat, R.CELLS); im.count = 0; im.frustumCulled = false; group.add(im); return im; };
  const hit = mk(new THREE.BoxGeometry(D * 0.62, D * 0.62, D * 0.62), new THREE.MeshStandardMaterial({ color: 0xff4a2a, emissive: 0xff3010, emissiveIntensity: 1.3, transparent: true, opacity: 0.9 }));
  const warm = mk(new THREE.SphereGeometry(0.14, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffa23a }));
  const cold = mk(new THREE.SphereGeometry(0.1, 10, 8), new THREE.MeshBasicMaterial({ color: 0x6fd3ff, transparent: true, opacity: 0.8 }));
  const m4 = new THREE.Matrix4();
  const put = (im, c) => { m4.makeTranslation(local(c)); im.setMatrixAt(im.count++, m4); im.instanceMatrix.needsUpdate = true; };
  return {
    group, plate, frames, layer: 0,
    world: (c) => group.localToWorld(local(c)),
    setLayer(y) { this.layer = y; plate.group.position.y = y * D - HALF - D * 0.45; },
    mark(c, v) { put(v === 2 ? hit : v === 1 ? warm : cold, c); },
    clear() { hit.count = warm.count = cold.count = 0; plate.clearTiles(); },
  };
}
const foe = makeCube(0xff5a5a, new THREE.Vector3(0, 0, 0));
const mine = makeCube(0x4aa3ff, new THREE.Vector3(22, 0, 0));
const CUBE = { foe, mine };
let yaw = 0.55, curView = 'mine';
function view(which, instant) {
  curView = which; const cu = CUBE[which];
  const c = cu.group.position.clone(); c.y += cu.layer * D - HALF - 0.2;
  c.x += 0.35; stage.frame(c, S * D + 2.6, S * D + 3.4, 0.92, instant, yaw);
}

// ---------- state ----------
let room, me, opp, bot = false, hud, pres, flow;
let mode = 'idle', myShips = [], sel = null, plan = { shots: [], power: null }, endCard = null, instant = false;
const myShipMesh = new Map(), temp = [], aimRings = [], embers = [];
const gd = () => (flow ? flow.gd() : {});
const hist = () => (flow ? flow.hist() : []);
const addTemp = (o, parent) => { parent.add(o); temp.push([o, parent]); return o; };

// ---------- ships ----------
const ROT = { x: [0, 0, 0], z: [0, -Math.PI / 2, 0], y: [0, 0, Math.PI / 2] };
function placeMesh(m, s) {
  const a = local(R.cellsOf(s)[0]), b = local(R.cellsOf(s).at(-1));
  m.position.copy(a.add(b).multiplyScalar(0.5)); m.rotation.set(...ROT[s.axis]);
}
function shipMesh(s, team) { const f = R.FLEET.find((x) => x.id === s.id); const m = capitalShip(s.len, team, D, f.hull); placeMesh(m, s); return m; }
function buildMyShips() {
  myShipMesh.forEach((m) => mine.group.remove(m)); myShipMesh.clear();
  for (const s of myShips) { const m = shipMesh(s, 'me'); mine.group.add(m); myShipMesh.set(s.id, m); }
}
stage.onFrame((dt) => {
  for (const p of embers) if (Math.random() < 0.05) stage.fx.spawn(p.x, p.y + 0.3, p.z, 0, 0.7, 0, 0.5, 0.2, 0.04, 1, 0.55, 0.15, 0.9, 0.5, 0);
  aimRings.forEach((r) => { r.rotation.z += dt * 2; });
});

// ---------- UI ----------
const bar = ui.el('<div class="bar"></div>'); document.body.appendChild(bar);
const layers = ui.el('<div style="position:fixed;left:10px;top:50%;transform:translateY(-50%);z-index:5;display:flex;flex-direction:column;gap:8px;align-items:center"></div>');
document.body.appendChild(layers);
const tip = ui.el('<div class="tip hide"></div>'); document.body.appendChild(tip);
const mini = miniMap(document.body, S * S + S - 1, S, 132); mini.show(false);
let tipTimer;
const showTip = (ic, text) => { tip.innerHTML = icon(ic, 18) + text; tip.classList.remove('hide'); clearTimeout(tipTimer); tipTimer = setTimeout(() => tip.classList.add('hide'), 2600); };

function drawLayers() {
  const cu = CUBE[curView], known = R.knownOf(hist(), me);
  const marks = (y) => { if (curView !== 'foe') return ''; const vals = R.layerCells(y).map((c) => known.get(c)); const h = vals.filter((v) => v === 2).length, w = vals.filter((v) => v === 1).length; return `<span style="display:flex;gap:2px">${'<i style="width:7px;height:7px;border-radius:2px;background:#ff5a2a"></i>'.repeat(h)}${'<i style="width:7px;height:7px;border-radius:50%;background:#ffa23a"></i>'.repeat(w)}</span>`; };
  layers.innerHTML = `<span style="color:var(--gold)">${icon('layers', 22)}</span>` + [3, 2, 1, 0].map((y) => `<button class="btn ${cu.layer === y ? 'sel' : ''}" data-l="${y}" style="min-width:54px;min-height:50px;font-size:18px">${y + 1}${marks(y)}</button>`).join('');
  layers.querySelectorAll('[data-l]').forEach((b) => { b.onclick = () => setLayer(+b.dataset.l); });
}
function setLayer(y) {
  if (y < 0 || y >= S) return;
  audio.click(); foe.setLayer(y); mine.setLayer(y); view(curView); drawLayers();
  if (mode === 'place') paintPlace(); else paintFoe();
  if (mode === 'aim') aimBar(hist());
}
function drawMini() {
  const H = hist(), aiming = mode === 'aim' || mode === 'fired';
  const occ = new Set(myShips.flatMap(R.cellsOf));
  const foeHits = new Set(H.filter((x) => x.by === opp && x.rs).flatMap((x) => x.rs.cells.filter((c) => c[1] === 2).map((c) => c[0])));
  const known = R.knownOf(H, me);
  mini.draw(aiming ? icon('ship', 14) + ' You · layers 1-4' : icon('target', 14) + ' Foe · layers 1-4', aiming ? '#4aa3ff' : '#ff7a7a', (col, row) => {
    if (col % (S + 1) === S) return { fill: 'rgba(0,0,0,0)' };
    const y = Math.floor(col / (S + 1)), x = col % (S + 1), c = R.idx(x, y, row);
    if (aiming) return { fill: occ.has(c) ? '#2f80ed' : undefined, x: foeHits.has(c) ? '#ff5a2a' : null };
    const v = known.get(c); return { fill: v === 2 ? '#ff5a2a' : undefined, dot: v === 1 ? '#ffa23a' : v === 0 ? 'rgba(111,211,255,.6)' : null };
  });
}

// ---------- placement ----------
function paintPlace() {
  mine.plate.clearTiles();
  for (const s of myShips) for (const c of R.cellsOf(s)) { const [x, y, z] = R.xyz(c); if (y === mine.layer) mine.plate.setTile(x + z * S, s.id === sel ? 0x8a6a10 : 0x1c4a8a); }
  myShipMesh.forEach((m, id) => m.scale.setScalar(id === sel ? 1.08 : 1));
}
function placeBar() {
  bar.innerHTML = `<button class="btn" id="bRot">${icon('rotate')}Turn</button><button class="btn" id="bRnd">${icon('shuffle')}Mix</button><span class="grow"></span><button class="btn primary pulse" id="bReady">${icon('check')}Ready</button>`;
  ui.$('#bRot', bar).onclick = rotateSel;
  ui.$('#bRnd', bar).onclick = () => { audio.click(); myShips.splice(0, myShips.length, ...R.randomFleet()); sel = null; buildMyShips(); flow.save(); paintPlace(); };
  ui.$('#bReady', bar).onclick = ready;
}
function moveShip(s, to) {
  const m = myShipMesh.get(s.id), from = m.position.clone(), r0 = m.rotation.clone();
  Object.assign(s, to); placeMesh(m, s);
  const p1 = m.position.clone(), r1 = m.rotation.clone();
  stage.tween(0.22, (t) => { m.position.lerpVectors(from, p1, t); m.rotation.set(r0.x + (r1.x - r0.x) * t, r0.y + (r1.y - r0.y) * t, r0.z + (r1.z - r0.z) * t); }, { ease: ease.back });
  audio.click(); flow.save(); paintPlace();
}
function rotateSel() {
  const s = myShips.find((x) => x.id === sel) || myShips[0]; sel = s.id;
  const axis = R.AXES[(R.AXES.indexOf(s.axis) + 1) % 3];
  for (let tries = 0; tries < 3; tries++) {
    const ax = R.AXES[(R.AXES.indexOf(axis) + tries) % 3];
    for (let back = 0; back < s.len; back++) {
      const t = { ...s, axis: ax, x: s.x - (ax === 'x' ? back : 0), y: s.y - (ax === 'y' ? back : 0), z: s.z - (ax === 'z' ? back : 0) };
      if (R.fits(myShips, t)) { moveShip(s, t); if (ax === 'y') showTip('layers', 'Standing up through layers'); return; }
    }
  }
  audio.miss();
}
function enterPlace() {
  mode = 'place'; sel = null; view('mine'); placeBar(); paintPlace(); drawLayers(); mini.show(false);
  hud.setTurn('wait', 'Hide ships', 'eye');
  if (!localStorage.getItem('fleetClash:hint:b')) setTimeout(() => { if (mode !== 'place') return; const b = layers.getBoundingClientRect(); ui.hint('Pick a layer', b.right + 40, b.top + 20); }, 900);
}
function tapPlace(c) {
  ui.clearHint(); localStorage.setItem('fleetClash:hint:b', '1');
  const on = myShips.find((s) => R.cellsOf(s).includes(c));
  if (on && on.id !== sel) { sel = on.id; audio.click(); paintPlace(); return; }
  if (on && on.id === sel) { rotateSel(); return; }
  if (!sel) { showTip('ship', 'Tap a ship first'); return; }
  const s = myShips.find((x) => x.id === sel), [x, y, z] = R.xyz(c), to = { ...s, x, y, z };
  if (R.fits(myShips, to)) moveShip(s, to); else { audio.miss(); mine.plate.setTile(x + z * S, 0xaa1010); setTimeout(paintPlace, 250); }
}
async function ready() {
  if (mode !== 'place') return;
  audio.chime(); mode = 'waitReady'; sel = null; paintPlace(); bar.innerHTML = '';
  hud.setTurn('wait', 'Waiting…', 'clock');
  await flow.ready(); flow.step();
}

// ---------- aiming ----------
function paintFoe() {
  const known = R.knownOf(hist(), me), y = foe.layer;
  foe.plate.clearTiles();
  R.layerCells(y).forEach((c, k) => { const v = known.get(c); if (v !== undefined) foe.plate.setTile(k, v === 2 ? 0x5a1408 : v === 1 ? 0x5a3a08 : 0x0d2a3a); });
  aimRings.splice(0).forEach((r) => foe.group.remove(r));
  plan.shots.forEach((c) => {
    const r = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 4, 1), new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide, depthTest: false }));
    r.rotation.x = -Math.PI / 2; r.position.copy(local(c)); r.position.y -= D * 0.38; r.renderOrder = 5; foe.group.add(r); aimRings.push(r);
    const [x, yy, z] = R.xyz(c); if (yy === y) foe.plate.setTile(x + z * S, 0x7a6010);
  });
  if (plan.power) R.layerCells(plan.power.layer).forEach((c, k) => { if (plan.power.layer === y && !known.has(c)) foe.plate.setTile(k, 0x1f5a3a); });
}
function aimBar(H) {
  const used = plan.shots.length + (plan.power ? 1 : 0), canSonar = !R.sonarUsed(H, me);
  bar.innerHTML = `<button class="btn ${canSonar ? '' : 'off'} ${plan.power ? 'sel' : ''}" id="bSonar">${icon('waves')}Sonar</button><span class="grow"></span><div class="pips">${Array.from({ length: R.SHOTS }, (_, i) => `<i class="pip ${i < used ? 'on' : ''}"></i>`).join('')}</div><button class="btn primary ${used === R.SHOTS ? 'pulse' : ''}" id="bFire" ${used ? '' : 'disabled'}>${icon('crosshair')}Fire</button>`;
  ui.$('#bSonar', bar).onclick = () => {
    audio.click();
    if (plan.power && plan.power.layer === foe.layer) plan.power = null;
    else { plan.power = { kind: 'sonar', layer: foe.layer }; if (plan.shots.length >= R.SHOTS) plan.shots.shift(); showTip('waves', 'Sonar: count ship parts on layer ' + (foe.layer + 1)); }
    paintFoe(); aimBar(H);
  };
  ui.$('#bFire', bar).onclick = fire;
}
function tapAim(c) {
  ui.clearHint(); localStorage.setItem('fleetClash:hint:b2', '1');
  const H = hist(), known = R.knownOf(H, me);
  if (plan.shots.includes(c)) plan.shots = plan.shots.filter((x) => x !== c);
  else if (known.has(c)) { audio.miss(); return; }
  else { if (plan.shots.length + (plan.power ? 1 : 0) >= R.SHOTS) { if (plan.shots.length) plan.shots.shift(); else plan.power = null; } plan.shots.push(c); stage.ring(foe.world(c).setY(foe.world(c).y - D * 0.4), 0xffd23f, 0.8, 0.3); }
  audio.click(); paintFoe(); aimBar(H);
}
async function fire() {
  if (mode !== 'aim' || (!plan.shots.length && !plan.power)) return;
  mode = 'fired'; bar.innerHTML = ''; audio.pew(); ui.clearHint();
  hud.setTurn('wait', 'Firing…', 'crosshair');
  const mv = { shots: plan.shots.slice() }; if (plan.power) mv.power = { ...plan.power };
  plan = { shots: [], power: null }; paintFoe();
  await flow.fire(mv);
}

// ---------- results ----------
async function applyResult(h) {
  const attack = h.by === me, which = attack ? 'foe' : 'mine', cu = CUBE[which], rs = h.rs, fast = instant;
  if (!fast) {
    if (!attack) { hud.setTurn('foe', 'Incoming!', 'flame'); ui.banner('INCOMING!', 'bad', 'flame', 900); audio.alarm(); ui.vibrate(80); }
    // show the layer of the first shot so the hit is easy to see
    const first = rs.cells[0]; if (first) { const y = R.xyz(first[0])[1]; foe.setLayer(y); mine.setLayer(y); }
    view(which); drawLayers(); await stage.wait(attack ? 0.5 : 0.9);
  }
  for (const [i, [c, v]] of rs.cells.entries()) {
    const p = cu.world(c);
    if (!fast) { await stage.wait(i ? 0.15 : 0); audio.pew(); await stage.bolt(cu.group.position.clone().add(new THREE.Vector3(0, 7, 6)), p, attack ? 0xffd23f : 0xff6a4a, 0.5, 1.5); }
    cu.mark(c, v);
    if (v === 2) {
      embers.push(p.clone());
      if (!fast) {
        stage.explode(p, 0.9); stage.shake(0.35); audio.hit(); ui.vibrate(40); ui.banner('HIT!', 'hit', 'flame', 700);
        if (!attack) { const s = myShips.find((x) => R.cellsOf(x).includes(c)); if (s) flashShip(stage, myShipMesh.get(s.id)); }
      }
    } else if (!fast) {
      if (v === 1) { stage.ring(p, 0xffa23a, 2.2, 0.8); stage.puff(p, [1, 0.6, 0.2]); audio.chime(); ui.banner('CLOSE!', '', 'flame', 700); }
      else { stage.ring(p, 0x6fd3ff, 1.4, 0.6); stage.puff(p); audio.miss(); }
    }
  }
  if (rs.sonar) {
    const lab = labelSprite(String(rs.sonar.count), rs.sonar.count ? '#5cf08a' : '#6fd3ff', 1.1);
    lab.position.set(HALF + D * 1.3, rs.sonar.layer * D - HALF, -HALF); addTemp(lab, cu.group);
    if (!fast) { const ring = cu.world(R.idx(1, rs.sonar.layer, 1)); stage.ring(ring.setX(ring.x + D / 2).setZ(ring.z + D / 2), 0x5cf08a, 6, 1.1); audio.chime(); await stage.wait(0.6); }
  }
  for (const s of rs.sunk || []) {
    let ship;
    if (attack) { ship = addTemp(shipMesh(s, 'foe'), foe.group); }
    else { ship = myShipMesh.get(s.id); }
    if (fast) { ship.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color?.multiplyScalar(0.25); } }); continue; }
    if (attack) { ship.scale.setScalar(0.01); await stage.tween(0.3, (t) => ship.scale.setScalar(t), { ease: ease.back }); }
    stage.explode(ship.getWorldPosition(new THREE.Vector3()), 1.8); stage.shake(0.75); stage.flash('#ffb060', 0.5); audio.sink(); ui.vibrate([90, 50, 160]);
    ui.banner(attack ? 'SUNK!' : 'SHIP LOST', attack ? 'good' : 'bad', attack ? 'trophy' : 'skull', 1200);
    await sinkShip(stage, ship, { depth: 0.15 });
  }
  if (!fast) await stage.wait(0.5);
}

// ---------- turn hooks ----------
function enterAim(H, fresh, inst) {
  if (mode === 'aim' && !fresh) return;
  mode = 'aim'; plan = { shots: [], power: null };
  view('foe'); paintFoe(); aimBar(H); drawLayers(); mini.show(true); drawMini();
  hud.setTurn('mine', 'Your turn', 'crosshair');
  if (fresh && !inst) { ui.banner('YOUR TURN', 'good', 'crosshair', 1100); audio.chime(); ui.vibrate([60, 40, 60]); }
  if (!localStorage.getItem('fleetClash:hint:b2')) setTimeout(() => { if (mode !== 'aim') return; const p = stage.toScreen(foe.world(R.idx(1, foe.layer, 1))); ui.hint('Tap 2 squares, then Fire', p.x, p.y); }, 1200);
}
function enterFoeTurn() {
  if (mode === 'foeTurn') return;
  mode = 'foeTurn'; bar.innerHTML = ''; view('mine'); drawLayers(); mini.show(true); drawMini();
  hud.setTurn('foe', 'Foe aiming…', 'clock');
}
function gameOver(won, H) {
  mode = 'over'; bar.innerHTML = ''; mini.show(false); layers.style.display = 'none';
  const shots = H.filter((x) => x.by === me && x.rs).flatMap((x) => x.rs.cells), hits = shots.filter((c) => c[1] === 2).length;
  hud.setTurn(won ? 'mine' : 'foe', won ? 'Victory' : 'Defeat', won ? 'trophy' : 'skull');
  if (won) { audio.win(); ui.banner('VICTORY!', 'good', 'trophy', 1500); } else { audio.lose(); ui.banner('FLEET LOST', 'bad', 'skull', 1500); view('foe'); }
  setTimeout(() => {
    endCard = showEnd({
      result: won ? 'win' : 'lose',
      stats: [{ icon: 'crosshair', label: 'Shots', value: shots.length }, { icon: 'flame', label: 'Hits', value: hits }, { icon: 'target', label: 'Warm', value: shots.filter((c) => c[1] === 1).length }, { icon: 'ship', label: 'Ships left', value: R.FLEET.length - R.sunkOf(H, me).length }],
      onRematch: () => flow.rematch(), onHome: () => { location.href = location.pathname; },
    });
  }, 1800);
}
let revealedG = -1;
function showReveal() {
  const rv = gd().reveal?.[opp]; if (!rv || mode !== 'over' || revealedG === flow.S.g) return;
  revealedG = flow.S.g;
  const sunk = new Set(R.sunkOf(hist(), opp).map((s) => s.id));
  rv.filter((s) => !sunk.has(s.id)).forEach((s) => addTemp(shipMesh(s, 'foe'), foe.group));
}
const hooks = {
  reset() { plan = { shots: [], power: null }; mode = 'waitReady'; layers.style.display = 'flex'; if (endCard) { endCard.close(); endCard = null; } temp.splice(0).forEach(([o, p]) => p.remove(o)); foe.clear(); mine.clear(); embers.length = 0; },
  ships: (s) => { myShips = s; buildMyShips(); },
  place: enterPlace,
  waitFoeReady: () => { hud.setTurn('wait', 'Foe hiding…', 'eye'); view('mine'); },
  applyResult: async (h, inst) => { instant = inst; try { await applyResult(h); } finally { instant = false; drawMini(); drawLayers(); } },
  aim: enterAim, foeTurn: enterFoeTurn, over: gameOver,
};

// ---------- input: tap the active layer, drag sideways to turn the cube ----------
tapper(canvas, (x, y) => {
  if (mode === 'place') { const hit = stage.pick(x, y, [mine.plate.tiles]); if (hit) tapPlace(R.idx(hit.instanceId % S, mine.layer, Math.floor(hit.instanceId / S))); }
  else if (mode === 'aim') { const hit = stage.pick(x, y, [foe.plate.tiles]); if (hit) tapAim(R.idx(hit.instanceId % S, foe.layer, Math.floor(hit.instanceId / S))); }
}, (dx, dy) => { if (mode === 'idle' || mode === 'over') return; yaw -= dx * 0.01; if (Math.abs(dy) > Math.abs(dx) * 2 && Math.abs(dy) > 14) return; view(curView, true); });
addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') { if (mode === 'aim') fire(); else if (mode === 'place') ready(); }
  if (e.key === 'ArrowUp') setLayer(CUBE[curView].layer + 1);
  if (e.key === 'ArrowDown') setLayer(CUBE[curView].layer - 1);
  if (e.key >= '1' && e.key <= '4') setLayer(+e.key - 1);
  if ((e.key === 'r' || e.key === 'R') && mode === 'place') rotateSel();
});

// ---------- boot ----------
myShips = R.randomFleet(); buildMyShips(); foe.setLayer(0); mine.setLayer(0);
layers.style.display = 'none';
const spin = stage.onFrame((dt) => { yaw += dt * 0.2; view('mine', true); });
hud = makeHud({ audio, onBack: () => { location.href = location.pathname; } }); hud.hide(true);
lobby({
  mode: MODE, name: 'CUBE', tagline: 'Hide in 3D · Hunt by layer', audio,
  rules: [{ icon: 'layers', label: 'Hide in 4 layers' }, { icon: 'crosshair', label: '2 shots a turn' }, { icon: 'flame', label: 'Orange = close' }, { icon: 'trophy', label: 'Sink all' }],
}).then((r) => {
  ({ room, me, bot } = r); opp = me === 'p1' ? 'p2' : 'p1';
  spin(); yaw = 0.55; hud.hide(false); hud.setRoom(r.code, bot); layers.style.display = 'flex';
  flow = seqFlow({ R, modeKey: MODE, room, me, bot, hooks });
  pres = presence(room, me, (on) => hud.setOnline(on));
  room.listen((m) => { if (!m || !m.meta) return; pres.check?.(m); flow.onMirror(m); showReveal(); });
});
