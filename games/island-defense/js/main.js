// Island Defense: phone tower defense. Raiders land from boats and march to your village hall; build archer, cannon,
// frost and catapult towers on the grass to stop them. Solo, or 2-player online co-op on one island (lobby-kit, no room numbers).
import { createLobby } from '../lobby-kit/lobby.js';
import { icon } from '../shared/icons.js';
import { DB_ROOT, stream, writer } from '../shared/net.js';
import * as R from './rules.js';
import { A, loadArt, render, spriteURL, tileURL, info, towerSprite, hallState, walkFrame, cellOf } from './gfx.js';
import { createSfx } from './sfx.js';

const sfx = createSfx();
const $ = (s, r = document) => r.querySelector(s);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GAMES = DB_ROOT + 'games/';
const NAME = { archer: 'Archer', cannon: 'Cannon', frost: 'Frost', catapult: 'Catapult' };
const RNAME = { small: 'Raider', fast: 'Runner', brute: 'Brute' };
document.body.insertAdjacentHTML('beforeend', '<canvas id="c"></canvas><div id="ui" hidden></div><div id="hurt"></div><div id="toast"></div><div id="boot"><div class="dots"><span></span><span></span><span></span></div></div>');
const cv = $('#c'), g = cv.getContext('2d');

let st = null, me = 'p1', mode = 'solo', roomInfo = null, uiPause = false, netPause = false, lastEv = 0, partner = '';
const V = { now: 0, s: 1, ox: 0, oy: 0, dpr: 1, camY: 0, panY: 0, fx: [], sel: 0, selR: 0, placing: null, shakeX: 0, shakeY: 0, shake: 0, hallShake: 0, hitStop: 0, area: null };
let toastT = 0;
function toast(msg, kind = '') { const t = $('#toast'); t.className = 'show ' + kind; t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 2300); }

// ---------- layout: fit the island between the top bar and the tower bar; tall screens pan with a drag ----------
const WW = R.COLS * R.TILE, WH = R.ROWS * R.TILE;
function layout() {
  const w = innerWidth, h = innerHeight, land = w > h && h < 600; V.dpr = Math.min(3, devicePixelRatio || 1);
  cv.width = Math.round(w * V.dpr); cv.height = Math.round(h * V.dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px';
  document.body.classList.toggle('land', land);
  const top = land ? 50 : 62, bot = land ? 0 : 96, right = land ? 96 : 0;
  const aw = w - right, ah = h - top - bot; V.area = { x: 0, y: top, w: aw, h: ah };
  const fitW = aw / WW, fitH = ah / WH; V.s = Math.min(fitW, Math.max(fitH, land ? 0.95 : 0.8));
  V.maxPan = Math.max(0, WH * V.s - ah); clampPan(); placeView();
}
const clampPan = () => { V.panY = Math.max(0, Math.min(V.maxPan, V.panY)); };
function placeView() { const a = V.area; V.ox = Math.round(a.x + (a.w - WW * V.s) / 2); V.oy = Math.round(V.maxPan > 0 ? a.y - V.panY : a.y + (a.h - WH * V.s) / 2); }
addEventListener('resize', layout);
const toWorld = (cx, cy) => ({ x: (cx - V.ox) / V.s, y: (cy - V.oy) / V.s });
const toScreen = (x, y) => ({ x: V.ox + x * V.s, y: V.oy + y * V.s });

// ---------- HUD ----------
let IMG = {};
const UI = (k, s = 2, dis) => spriteURL(dis ? 'ui_icons_disabled.png' : 'ui_icons.png', info('ui_icons.png').cols.indexOf(k), 0, s);
function buildHud() {
  IMG = { heart: UI('lives'), coin: spriteURL('coin_sheet.png', 0, 0, 2), coinS: spriteURL('coin_sheet.png', 0, 0, 1), flag: spriteURL('wave_flag.png', 0, 0, 2) };
  const ui = $('#ui'); ui.innerHTML = '';
  ui.append(el('<div id="top">' +
    '<button class="tb" id="tLives" aria-label="Lives"><img src="' + IMG.heart + '" width="40" height="40" alt=""><span class="tc"><b id="lives">20</b><span class="tl">Lives</span></span></button>' +
    '<button class="tb gold" id="tGold" aria-label="Gold"><img src="' + IMG.coin + '" width="28" height="28" alt=""><span class="tc"><b id="gold">0</b><span class="tl">Gold</span></span></button>' +
    '<button class="tb wave" id="tWave" aria-label="Wave"><img src="' + IMG.flag + '" width="36" height="36" alt=""><span class="tc"><b id="waveN">0/12</b><span class="tl" id="waveL">Wave</span><span class="hbar"><i class="foe" id="waveBar"></i></span></span></button>' +
    '<button class="sb" id="bHelp">' + icon('help', 22) + '<em>Help</em></button><button class="sb" id="bMenu">' + icon('menu', 22) + '<em>Menu</em></button></div>'));
  const bar = el('<div id="shop"></div>');
  for (const k of R.KINDS) bar.append(el('<button class="ub" data-k="' + k + '"><img data-k="' + k + '" src="' + UI(k) + '" width="48" height="48" alt=""><em>' + NAME[k] + '</em><span class="cost"><img src="' + IMG.coinS + '" width="14" height="14" alt=""><b>' + R.COST[k][0] + '</b></span></button>'));
  bar.append(el('<button class="ub next" id="bWave"><img src="' + IMG.flag + '" width="48" height="48" alt=""><em id="bWaveL">Next wave</em><span class="cost" id="bWaveS">Tap to start</span></button>'));
  ui.append(bar); ui.append(el('<div id="banner"></div>')); ui.append(el('<div id="netw" hidden>Waiting for your partner…</div>'));
  $('#tLives').onclick = () => openCard('lives'); $('#tGold').onclick = () => openCard('gold'); $('#tWave').onclick = () => openCard('wave');
  $('#bMenu').onclick = openMenu; $('#bHelp').onclick = openHelp; $('#bWave').onclick = () => { sfx.click(); openCard('nextWave'); };
  bar.querySelectorAll('.ub[data-k]').forEach((b) => { b.onclick = () => { sfx.click(); if (V.placing === b.dataset.k) { stopPlacing(); return; } openCard('tower', { k: b.dataset.k }); }; });
}
let shown = {};
function updateHud() {
  const set = (id, v) => { if (shown[id] !== v) { shown[id] = v; $('#' + id).textContent = v; } };
  set('lives', st.lives); set('gold', Math.floor(st.gold)); set('waveN', st.wave + '/' + R.WAVES);
  $('#tLives').classList.toggle('low', st.lives <= 6);
  const left = st.waveOn ? Math.max(0, st.waveLeft) : 0; $('#waveBar').style.width = (st.waveOn && st.waveTotal ? 100 * left / st.waveTotal : 0) + '%';
  set('waveL', 'Wave');
  document.querySelectorAll('#shop .ub[data-k]').forEach((b) => { const k = b.dataset.k, ok = st.gold >= R.COST[k][0]; if (b._ok !== ok) { b._ok = ok; b.classList.toggle('poor', !ok); } b.classList.toggle('sel', V.placing === k); });
  const wb = $('#bWave'), can = !st.waveOn && st.wave < R.WAVES && !st.over;
  wb.classList.toggle('ready', can); set('bWaveL', st.waveOn ? 'Wave ' + st.wave : 'Next wave'); set('bWaveS', st.waveOn ? 'Raiders coming' : st.wave >= R.WAVES ? 'Last wave' : 'Wave ' + (st.wave + 1));
  $('#netw').hidden = !netPause;
}
function pulse(id) { const h = document.getElementById(id); if (!h) return; h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); }
function banner(txt, kind = '') { const b = $('#banner'); b.className = ''; b.textContent = txt; void b.offsetWidth; b.className = 'show ' + kind; }

// ---------- tap cards ----------
const TW = {
  archer: { say: 'Shoots fast arrows at the raider closest to your hall.', good: ['Fast shots', 'Good range'], bad: ['Weak vs Brutes'] },
  cannon: { say: 'Fires heavy cannonballs that blast a small group of raiders.', good: ['Hits groups', 'Big damage'], bad: ['Slow to reload', 'Short range'] },
  frost: { say: 'Shoots ice that slows raiders down so other towers can hit them more.', good: ['Slows raiders'], bad: ['Tiny damage'] },
  catapult: { say: 'Throws big rocks very far and squashes groups where they land.', good: ['Longest range', 'Huge splash'], bad: ['Very slow', 'Can miss up close'] },
};
const RD = {
  small: { say: 'A raider with an axe. He walks to your hall and hurts it.', good: ['Easy to stop'], bad: ['Costs 1 life'] },
  fast: { say: 'A runner who sprints down the road. Slow him with Frost.', good: ['Low health'], bad: ['Very fast', 'Costs 1 life'] },
  brute: { say: 'A big brute with lots of health. He walks slow but hits hard.', good: ['Slow walker', 'Lots of gold'], bad: ['Tons of health', 'Costs 3 lives'] },
};
const c = (p, ic) => ({ p, ic });
const towerPic = (k, lv = 1) => { const ts = towerSprite({ k, lv, aim: 4 }); return spriteURL(ts.n, ts.col, ts.row, 2); };
const raiderPic = (k) => { const wf = walkFrame(k, 'down', 0); return spriteURL(wf.n, 0, wf.row, 3); };
const CARDS = {
  tower: ({ k, id }) => {
    const t = id ? st.towers.find((x) => x.id === id) : null; const S = R.TOWER[k], lv = t ? t.lv : 1;
    const stat = 'Range ' + S.range[lv - 1] + ' tiles · Hit ' + S.dmg[lv - 1] + (S.slow ? ' · Slow ' + Math.round(S.slow[lv - 1] * 100) + '%' : '');
    const mine = !t || t.by === me;
    return { t: NAME[k] + ' tower' + (t ? '' : ''), pic: towerPic(k, lv), say: TW[k].say, sub: stat + (t && mode !== 'solo' ? ' · Built by ' + (mine ? 'you' : partner || 'your partner') : ''),
      good: TW[k].good.map((p) => c(p)), bad: TW[k].bad.map((p) => c(p)), lv: t ? t.lv : 0, max: t ? 3 : 0, tower: t, k, mine };
  },
  raider: ({ id }) => { const r0 = st.raiders.find((x) => x.id === id); const k = r0 ? r0.k : 'small';
    return { t: RNAME[k], pic: raiderPic(k), say: RD[k].say, sub: r0 ? 'Health ' + Math.max(0, Math.ceil(r0.hp)) + ' of ' + r0.max + (r0.slowF ? ' · Slowed' : '') : '', good: RD[k].good.map((p) => c(p)), bad: RD[k].bad.map((p) => c(p)) }; },
  raiderInfo: ({ k }) => ({ t: RNAME[k], pic: raiderPic(k), say: RD[k].say, sub: 'Health ' + R.RAIDER[k].hp + ' · Gold ' + R.RAIDER[k].gold, good: RD[k].good.map((p) => c(p)), bad: RD[k].bad.map((p) => c(p)) }),
  hall: () => ({ t: 'Village hall', pic: spriteURL('village_hall.png', st ? hallState(st) : 0, 0, 1.5), say: 'Your home. Every raider who reaches it burns it and costs lives.', sub: st ? 'Lives ' + st.lives + ' of ' + st.maxLives : '', good: [c('Protect it')], bad: [c('0 lives = you lose')] }),
  boat: () => ({ t: 'Raider boat', pic: spriteURL('raider_boat.png', 4, 0, 2), say: 'Boats sail to a beach and drop raiders on the road.', good: [c('Watch the beaches')], bad: [c('Brings raiders')] }),
  road: () => ({ t: 'Dirt road', pic: tileURL('path_NS'), say: 'Raiders walk this road to your hall. You cannot build on it.', good: [c('Build next to it')], bad: [c('Raider path')] }),
  landing: ({ lane }) => ({ t: (R.laneOf(lane)?.name || 'Beach') + ' landing', pic: tileURL('landing_' + (R.laneOf(lane)?.side || 'S')), say: 'Raider boats land here, then the raiders march up the road.', good: [c('Towers near here hit first')], bad: [c('Raiders start here')] }),
  beach: () => ({ t: 'Beach', pic: tileURL('shore_S'), say: 'Sand around the island. Towers only go on grass.', good: [], bad: [c('No building')] }),
  water: () => ({ t: 'Sea', pic: tileURL('water_0'), say: 'The sea around your island. Raider boats come from here.', good: [], bad: [c('Boats come from here')] }),
  grass: ({ c: cc, r }) => ({ t: 'Open grass', pic: tileURL('grass_a'), say: 'An empty spot. Pick a tower to build here.', good: [c('Build spot')], bad: [], build: { c: cc, r } }),
  lives: () => ({ t: 'Lives', pic: UI('lives', 3), say: 'How much more your hall can take. Raiders that reach it cost lives.', sub: st ? st.lives + ' of ' + st.maxLives + ' left' : '', good: [c('Keep it above 0')], bad: [c('Brute = 3 lives')] }),
  gold: () => ({ t: 'Gold', pic: UI('gold', 3), say: 'Spend gold to build and upgrade towers. Stop raiders to earn more.', sub: st ? Math.floor(st.gold) + ' gold now' : '', good: [c('Raiders drop gold'), c('Bonus after each wave')], bad: [] }),
  wave: () => ({ t: 'Waves', pic: spriteURL('wave_flag.png', 0, 0, 3), say: 'Stop all ' + R.WAVES + ' waves of raiders to win the island.', sub: st ? (st.waveOn ? 'Wave ' + st.wave + ' · ' + Math.max(0, st.waveLeft) + ' raiders left' : st.wave + ' of ' + R.WAVES + ' waves done') : '', good: [c('Win after wave ' + R.WAVES)], bad: [c('Waves get bigger')] }),
  nextWave: () => { const n = Math.min(R.WAVES, st.wave + 1), list = R.waveList(n), cnt = (k) => list.filter((x) => x === k).length;
    const lanes = R.waveLanes(n).map((l) => R.laneOf(l).name.replace(' beach', '')).join(', ');
    return { t: st.waveOn ? 'Wave ' + st.wave + ' is on' : 'Wave ' + n, pic: spriteURL('wave_flag.png', 0, 0, 3), say: st.waveOn ? 'Stop these raiders first, then start the next wave.' : 'Start the next wave when your towers are ready.',
      sub: 'Raiders ' + cnt('small') + (cnt('fast') ? ' · Runners ' + cnt('fast') : '') + (cnt('brute') ? ' · Brutes ' + cnt('brute') : '') + ' · Beaches: ' + lanes,
      good: [c('Wave bonus ' + (20 + 5 * n) + ' gold')], bad: [c(list.length + ' raiders')], wave: !st.waveOn && st.wave < R.WAVES }; },
};
let cardOpen = null;
function speak(text) { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; speechSynthesis.speak(u); } catch (e) { /* no voice */ } }
function closeCard() { if (cardOpen) { cardOpen.remove(); cardOpen = null; } V.sel = 0; V.selR = 0; try { speechSynthesis.cancel(); } catch (e) { /* ignore */ } uiPause = !!document.querySelector('.screen.menu'); }
const chipHtml = (x) => (x.ic ? '<img src="' + x.ic + '" alt="">' : '') + '<span>' + esc(x.p) + '</span>';
function openCard(key, arg = {}) {
  closeCard(); sfx.unlock(); const cd = CARDS[key](arg);
  const lvl = cd.max ? '<div class="lv">Level <b>' + cd.lv + '</b> of ' + cd.max + '<span class="pips">' + [0, 1, 2].map((i) => '<i class="' + (i < cd.lv ? 'on' : '') + '"></i>').join('') + '</span></div>' : '';
  const sh = el('<div class="sheet" role="dialog"><div class="sh-pic"><img src="' + cd.pic + '" alt=""></div><div class="sh-body"><h3>' + esc(cd.t) + '</h3><p>' + esc(cd.say) + '</p>' + (cd.sub ? '<p class="sm">' + esc(cd.sub) + '</p>' : '') + lvl +
    '<div class="chips">' + cd.good.map((x) => '<span class="chipg good">' + icon('check', 16) + chipHtml(x) + '</span>').join('') + cd.bad.map((x) => '<span class="chipg bad">' + icon('alert', 16) + chipHtml(x) + '</span>').join('') + '</div></div>' +
    '<div class="sh-build"></div><div class="sh-acts"><button class="btn" id="cRead">' + icon('sound', 22) + '<em>Read</em></button><span class="grow"></span><button class="btn" id="cClose">' + icon('x', 22) + '<em>Close</em></button></div></div>');
  document.body.append(sh); cardOpen = sh; if (mode === 'solo') uiPause = true;
  const acts = $('.sh-acts', sh), grow = $('.grow', acts), bld = $('.sh-build', sh);
  $('#cRead', sh).onclick = () => speak(cd.t + '. ' + cd.say + (cd.good.length ? ' Good for you: ' + cd.good.map((x) => x.p).join(', ') + '.' : '') + (cd.bad.length ? ' Watch out: ' + cd.bad.map((x) => x.p).join(', ') + '.' : ''));
  $('#cClose', sh).onclick = () => { sfx.click(); closeCard(); };
  const gbtn = (id, html, fn, cls = 'primary') => { const b = el('<button class="btn ' + cls + '" id="' + id + '">' + html + '</button>'); b.onclick = fn; return b; };
  const coin = (n) => '<img src="' + IMG.coin + '" width="20" height="20" alt="">' + n;
  if (key === 'tower' && cd.tower) { // a built tower: Upgrade and Sell
    const t = cd.tower; V.sel = t.id;
    const uc = R.upCost(t); const ub = gbtn('cUp', '<img src="' + UI('upgrade', 1) + '" width="24" height="24" alt="">' + (uc == null ? 'Top level' : 'Upgrade · ' + uc), () => doCmd({ a: 'up', id: t.id }, () => openCard('tower', { k: t.k, id: t.id })));
    if (uc == null) ub.disabled = true; else if (st.gold < uc) ub.classList.add('poor'); acts.insertBefore(ub, grow);
    if (cd.mine) acts.insertBefore(gbtn('cSell', '<img src="' + UI('sell', 1) + '" width="24" height="24" alt="">Sell · ' + R.sellValue(t), () => doCmd({ a: 'sell', id: t.id }, closeCard), 'sell'), grow);
  } else if (key === 'tower') { // shop button: how to build it
    acts.insertBefore(gbtn('cPlace', coin('Build · ' + R.COST[cd.k][0]), () => { closeCard(); startPlacing(cd.k); }, st.gold >= R.COST[cd.k][0] ? 'primary' : 'primary poor'), grow);
  }
  if (cd.build) { // open grass: the four towers
    for (const k of R.KINDS) { const b = el('<button class="bopt' + (st.gold < R.COST[k][0] ? ' poor' : '') + '" data-k="' + k + '"><img src="' + UI(k, 2) + '" width="44" height="44" alt=""><em>' + NAME[k] + '</em><span class="cost"><img src="' + IMG.coinS + '" width="14" height="14" alt=""><b>' + R.COST[k][0] + '</b></span></button>');
      b.onclick = () => doCmd({ a: 'build', k, c: cd.build.c, r: cd.build.r }, closeCard); bld.append(b); }
  }
  if (key === 'nextWave' && cd.wave) acts.insertBefore(gbtn('cWave', '<img src="' + IMG.flag + '" width="24" height="24" alt="">Start wave ' + (st.wave + 1), () => doCmd({ a: 'wave' }, closeCard)), grow);
  if (key === 'raider') V.selR = arg.id;
}
const WHY = { gold: (r) => 'Need ' + r.need + ' more gold', spot: () => 'Build on open grass', max: () => 'Already at the top level', notyours: () => 'Only the builder can sell it', on: () => 'Stop this wave first', over: () => 'The game is over', gone: () => 'That tower is gone', last: () => 'That was the last wave' };
function doCmd(cm, after) {
  sfx.unlock();
  if (mode === 'guest') { // check locally, send to the host, show it right away
    const test = JSON.parse(JSON.stringify(st)); const r = R.cmd(test, me, cm); if (!r.ok) { sfx.no(); toast(WHY[r.why] ? WHY[r.why](r) : 'Not now', 'bad'); return false; }
    const s = ++net.cs; net.pending.push({ s, c: cm }); R.cmd(st, me, cm); net.push(); after && after(); return true;
  }
  const r = R.cmd(st, me, cm); if (!r.ok) { sfx.no(); toast(WHY[r.why] ? WHY[r.why](r) : 'Not now', 'bad'); return false; }
  after && after(); saveSoon(); return true;
}
function startPlacing(k) { V.placing = k; toast('Tap open grass to build ' + (k === 'archer' ? 'an ' : 'a ') + NAME[k] + ' tower', 'good'); updateHud(); }
function stopPlacing() { V.placing = null; updateHud(); }

// ---------- input: tap to pick, drag to pan on tall screens ----------
let drag = null;
cv.addEventListener('pointerdown', (e) => { sfx.unlock(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY, py: V.panY, t: performance.now(), moved: false }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; const dy = e.clientY - drag.y; if (Math.hypot(e.clientX - drag.x, dy) > 9) drag.moved = true; if (drag.moved && V.maxPan > 0) { V.panY = drag.py - dy; clampPan(); placeView(); } });
const up = (e) => { if (!drag || e.pointerId !== drag.id) return; const tap = !drag.moved && performance.now() - drag.t < 600; const x = drag.x, y = drag.y; drag = null; if (tap && e.type === 'pointerup') pick(x, y); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
function pick(cx, cy) {
  if (!st) return; const w = toWorld(cx, cy), col = Math.floor(w.x / R.TILE), row = Math.floor(w.y / R.TILE);
  if (V.placing) { if (R.canBuildCell(st, col, row)) { const k = V.placing; doCmd({ a: 'build', k, c: col, r: row }); stopPlacing(); return; } stopPlacing(); }
  let best = null, bd = 24; for (const r0 of st.raiders) { const d = Math.hypot(r0.x - w.x, r0.y - 15 - w.y); if (d < bd) { bd = d; best = r0; } }
  if (best) { sfx.click(); return openCard('raider', { id: best.id }); }
  const t = R.towerAt(st, col, row); if (t) { sfx.click(); return openCard('tower', { k: t.k, id: t.id }); }
  const bt = st.boats.find((b) => Math.hypot(b.x - w.x, b.y - w.y) < 36); if (bt) { sfx.click(); return openCard('boat'); }
  const kd = R.kindAt(col, row); sfx.click();
  if (kd === 'h') return openCard('hall');
  if (kd === 'l') { const L = R.LANES.find((l) => l.landing.c === col && l.landing.r === row); return openCard('landing', { lane: L.id }); }
  if (kd === 'p') return openCard('road'); if (kd === 'w') return openCard('water');
  if (kd === 'g') return openCard('grass', { c: col, r: row });
}
addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeCard(); stopPlacing(); } });

// ---------- juice ----------
function shakeAdd(a) { V.shake = Math.min(6, V.shake + a); }
function flyCoin(x, y, n) { // a spinning coin pops out of the raider and flies to the Gold counter
  const p = toScreen(x, y - 10), gb = $('#tGold img').getBoundingClientRect(); const d = el('<div class="fcoin"></div>'); d.style.left = p.x - 14 + 'px'; d.style.top = p.y - 14 + 'px'; document.body.append(d);
  const tx = gb.left + gb.width / 2 - (p.x), ty = gb.top + gb.height / 2 - (p.y);
  const an = d.animate([{ transform: 'translate(0,0) scale(.6)' }, { transform: 'translate(0,-26px) scale(1.15)', offset: 0.28 }, { transform: 'translate(' + tx + 'px,' + ty + 'px) scale(.8)' }], { duration: 720, easing: 'cubic-bezier(.4,0,.6,1)' });
  an.onfinish = () => { d.remove(); sfx.coin(); pulse('tGold'); };
}
function onEvents() {
  const evs = st.ev.filter((e) => e.s > lastEv); if (st.evSeq < lastEv) lastEv = st.evSeq; if (!evs.length) return; lastEv = evs[evs.length - 1].s;
  for (const e of evs) {
    if (e.ty === 'fire') sfx.fire(e.k);
    else if (e.ty === 'hit') { V.fx.push({ ty: 'hit', k: e.k, x: e.x, y: e.y, big: e.big, t0: V.now }); if (e.big) { shakeAdd(e.k === 'rock' ? 2.2 : 1.2); sfx.boom(e.k === 'rock'); } else sfx.hit(e.k); }
    else if (e.ty === 'die') { V.fx.push({ ty: 'death', k: e.k, x: e.x, y: e.y, face: e.face, t0: V.now }); sfx.die(e.k === 'brute'); flyCoin(e.x, e.y, e.gold); if (e.k === 'brute') { V.hitStop = 0.07; shakeAdd(2.5); } }
    else if (e.ty === 'leak') { V.hallShake = 0.45; shakeAdd(3 + e.harm); sfx.hurt(); pulse('hurt'); pulse('tLives'); }
    else if (e.ty === 'build') { V.fx.push({ ty: 'hit', k: 'dust', x: e.x, y: e.y + 6, big: 1, t0: V.now }); sfx.build(); }
    else if (e.ty === 'up') { V.fx.push({ ty: 'hit', k: 'ice', x: e.x, y: e.y, big: 1, t0: V.now }); sfx.buy(); if (cardOpen && V.sel === e.id) { const t = st.towers.find((x) => x.id === e.id); if (t) openCard('tower', { k: t.k, id: t.id }); } }
    else if (e.ty === 'sell') { flyCoin(e.x, e.y, e.gold); V.fx.push({ ty: 'hit', k: 'dust', x: e.x, y: e.y + 6, big: 1, t0: V.now }); }
    else if (e.ty === 'boat') sfx.splash();
    else if (e.ty === 'wave') { sfx.horn(); banner('Wave ' + e.n, 'red'); if (e.by && e.by !== me) toast((partner || 'Your partner') + ' started wave ' + e.n); }
    else if (e.ty === 'clear') { banner('Wave ' + e.n + ' stopped! +' + e.gold, 'gold'); sfx.capture(true); pulse('tGold'); saveSoon(); }
    else if (e.ty === 'over') setTimeout(endScreen, 900);
  }
}
function stepFx(dt) {
  V.fx = V.fx.filter((f) => V.now - f.t0 < (f.ty === 'death' ? 3 : 0.6));
  if (V.hallShake > 0) V.hallShake -= dt;
  if (V.shake > 0.05) { V.shakeX = (Math.random() * 2 - 1) * V.shake; V.shakeY = (Math.random() * 2 - 1) * V.shake; V.shake *= Math.pow(0.0015, dt); } else { V.shake = 0; V.shakeX = V.shakeY = 0; }
}

// ---------- online co-op: host runs the island, guest predicts and sends its commands ----------
let net = null;
function snapJSON() { const o = { ...st, ev: st.ev.slice(-16) }; return JSON.stringify(o, (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v)); }
function startNet() {
  const base = GAMES + roomInfo.id; net = { recvAt: Date.now(), snapAt: Date.now(), gotSnap: false, sendT: 0, touchT: 0, cs: 0, pending: [], beatT: 0, inAt: 0 };
  if (mode === 'host') {
    net.sendSnap = writer(base + '/snap.json'); net.save = writer(base + '/st.json');
    net.stop = stream(base + '/in/p2.json', (m) => { if (!m || typeof m !== 'object' || !m.at) return; if (m.at !== net.inAt) { net.inAt = m.at; net.recvAt = Date.now(); }
      if (m.name) partner = m.name; for (const x of Object.values(m.cmds || {}).sort((a, b) => a.s - b.s)) if (x && x.s > (st.ack.p2 || 0)) { R.cmd(st, 'p2', x.c); st.ack.p2 = x.s; } });
  } else {
    net.sendIn = writer(base + '/in/p2.json'); net.cs = Date.now() % 1e9; // command numbers keep rising across reloads
    net.push = () => net.sendIn({ at: Date.now(), name: localStorage.getItem('islandDefense:name') || 'Captain', cmds: net.pending.slice(-20) });
    net.stop = stream(base + '/snap.json', (m) => { if (m && m.j) applySnap(m.j); });
  }
}
function applySnap(j) {
  let s; try { s = JSON.parse(j); } catch (e) { return; }
  net.pending = net.pending.filter((x) => x.s > (s.ack?.p2 || 0)); for (const x of net.pending) R.cmd(s, 'p2', x.c); // keep my not-yet-seen commands
  const wasOver = st && st.over; st = s; net.snapAt = Date.now(); if (!net.gotSnap) { net.gotSnap = true; lastEv = st.evSeq; } if (s.hostName) partner = s.hostName;
  if (st.over && !wasOver) setTimeout(endScreen, 900);
}
function netTick(dt) {
  const now = Date.now();
  if (mode === 'host') {
    st.hostName = localStorage.getItem('islandDefense:name') || 'Captain';
    if ((net.sendT -= dt) <= 0) { net.sendT = 0.25; net.sendSnap({ j: snapJSON(), at: now }); }
    netPause = !st.over && now - net.recvAt > 6000;
  } else {
    if ((net.beatT -= dt) <= 0) { net.beatT = 1; net.push(); }
    netPause = !st.over && (!net.gotSnap || now - net.snapAt > 6000);
  }
  if ((net.touchT -= dt) <= 0) { net.touchT = 30; lobby.touch(roomInfo.id, roomInfo.name, me); }
}

// ---------- save ----------
let saveT = 3;
const saveSoon = () => { saveT = Math.min(saveT, 0.3); };
function saveNow() {
  if (!st) return;
  if (mode === 'solo') { if (st.over) lobby.clearSolo(); else lobby.saveSolo(JSON.parse(snapJSON()), { label: R.label(st) }); }
  else if (mode === 'host' && net) { net.save({ j: snapJSON(), label: R.label(st), over: !!st.over, at: Date.now() }); if (st.over) lobby.endGame(); }
}

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; V.now = now / 1000;
  if (st) {
    const paused = (mode === 'solo' && uiPause) || netPause || st.over;
    if (V.hitStop > 0) V.hitStop -= dt; else if (!paused) R.step(st, dt);
    if (net) netTick(dt);
    onEvents(); stepFx(dt);
    if (mode !== 'guest' && (saveT -= dt) <= 0) { saveT = 3; saveNow(); }
    updateHud(); render(g, V, st);
    if (cardOpen && V.sel && !st.towers.some((t) => t.id === V.sel)) closeCard();
  } else if (backdrop) { V.now = now / 1000; R.step(backdrop, dt); if (backdrop.over || backdrop.t > 120) backdrop = makeBackdrop(); render(g, V, backdrop); }
  requestAnimationFrame(frame);
}
let backdrop = null;
function makeBackdrop() { // start screen: a quiet island with a few towers holding off a wave
  const b = R.newGame(); b.gold = 9999; [['archer', 5, 9], ['cannon', 3, 7], ['frost', 5, 12], ['catapult', 6, 7], ['archer', 3, 11]].forEach(([k, c0, r]) => R.cmd(b, 'p1', { a: 'build', k, c: c0, r }));
  R.cmd(b, 'p1', { a: 'wave' }); b.wave = 3; b.plan = R.wavePlan(4); return b;
}

// ---------- screens ----------
function screen(cls = '') { const s = el('<div class="screen ' + cls + '"></div>'); document.body.append(s); return s; }
function openMenu() {
  sfx.click(); closeCard(); if (mode === 'solo') uiPause = true;
  const s = screen('menu clear');
  s.append(el('<div class="lk-h">' + icon('menu', 26) + 'Menu</div>'));
  s.append(el('<div class="col"><button class="btn primary" id="mRes">' + icon('play') + 'Back to the game</button><button class="btn" id="mHelp">' + icon('help') + 'How to play</button>' +
    '<button class="btn" id="mSnd">' + icon(sfx.muted ? 'mute' : 'sound') + (sfx.muted ? 'Sound is off' : 'Sound is on') + '</button><button class="btn" id="mLeave">' + icon('home') + (mode === 'solo' ? 'Save and leave' : 'Leave (the game is saved)') + '</button></div>'));
  if (mode !== 'solo') s.append(el('<div class="sub">Co-op with ' + esc(partner || 'your partner') + '. The island keeps going while this menu is open.</div>'));
  $('#mRes', s).onclick = () => { sfx.click(); s.remove(); uiPause = !!cardOpen; };
  $('#mHelp', s).onclick = () => { s.remove(); openHelp(); };
  $('#mSnd', s).onclick = () => { sfx.toggle(); s.remove(); openMenu(); };
  $('#mLeave', s).onclick = () => { saveNow(); setTimeout(() => location.reload(), 400); };
}
function openHelp() {
  sfx.click(); closeCard(); if (mode === 'solo') uiPause = true;
  const s = screen('menu help');
  const step = (pic, h, p) => '<div class="hstep"><img src="' + pic + '" alt=""><div><b>' + h + '</b><span>' + p + '</span></div></div>';
  s.append(el('<div class="hwrap"><div class="lk-h">' + icon('help', 26) + 'How to play</div>' +
    step(spriteURL('raider_boat.png', 4, 0, 1), '1. Raiders land', 'Boats drop raiders on the beaches. They walk the dirt road to your village hall.') +
    step(UI('archer'), '2. Build towers', 'Tap open grass and pick a tower, or tap a tower at the bottom, then tap grass. Towers shoot by themselves.') +
    step(UI('upgrade'), '3. Upgrade or sell', 'Tap a tower to see its range. Upgrade it twice to make it stronger, or sell it for some gold back.') +
    step(spriteURL('wave_flag.png', 0, 0, 2), '4. Start waves', 'Tap Next wave when you are ready. Stopping a wave pays bonus gold.') +
    step(spriteURL('village_hall.png', 0, 0, 1), '5. Win', 'Stop all ' + R.WAVES + ' waves. Each raider that reaches the hall costs lives. 0 lives and you lose.') +
    '<div class="sub">Colors: red = danger, green = good, gold = reward, blue = you. Tap anything below, or anything on the map, to learn about it.</div><div class="hgrid"></div>' +
    '<button class="btn primary" id="hBack">' + icon('play') + 'Back</button></div>'));
  const grid = $('.hgrid', s);
  const items = [['tower', 'Archer', { k: 'archer' }], ['tower', 'Cannon', { k: 'cannon' }], ['tower', 'Frost', { k: 'frost' }], ['tower', 'Catapult', { k: 'catapult' }], ['raiderInfo', 'Raider', { k: 'small' }], ['raiderInfo', 'Runner', { k: 'fast' }], ['raiderInfo', 'Brute', { k: 'brute' }],
    ['boat', 'Boat'], ['hall', 'Hall'], ['road', 'Road'], ['landing', 'Landing', { lane: 'S' }], ['grass', 'Grass', { c: -1, r: -1 }], ['lives', 'Lives'], ['gold', 'Gold'], ['wave', 'Waves']];
  for (const [k, lab, arg] of items) { const cd = CARDS[k](arg || {}); const b = el('<button class="htile"><img src="' + cd.pic + '" alt=""><em>' + lab + '</em></button>'); b.onclick = () => { openCard(k === 'grass' ? 'grassInfo' : k, arg); }; grid.append(b); }
  $('#hBack', s).onclick = () => { sfx.click(); s.remove(); closeCard(); uiPause = false; };
}
CARDS.grassInfo = () => ({ ...CARDS.grass({ c: -1, r: -1 }), build: null });
function endScreen() {
  if (document.querySelector('.screen.end')) return;
  const won = st.over.win; (won ? sfx.win : sfx.lose)(); closeCard(); stopPlacing(); document.querySelectorAll('.screen.menu').forEach((s) => s.remove());
  const s = screen('end'); const S = st.stats;
  s.append(el('<div><img src="' + spriteURL('village_hall.png', won ? 0 : 2, 0, 2) + '" alt="" class="endpic"><div class="title ' + (won ? '' : 'lose') + '">' + (won ? 'Island saved!' : 'The hall burned') + '</div><div class="sub">' + (won ? 'You stopped all ' + R.WAVES + ' waves of raiders.' : 'The raiders reached your hall on wave ' + st.wave + '.') + '</div></div>'));
  s.append(el('<div class="stats"><div><b>' + st.wave + '/' + R.WAVES + '</b><span>Waves</span></div><div><b>' + st.lives + '</b><span>Lives left</span></div><div><b>' + S.kills + '</b><span>Raiders stopped</span></div><div><b>' + S.built + '</b><span>Towers built</span></div></div>'));
  const col = el('<div class="col"></div>'); s.append(col);
  if (mode === 'solo') { lobby.clearSolo(); const b = el('<button class="btn primary" id="eAgain">' + icon('repeat') + 'Play again</button>'); b.onclick = () => { s.remove(); startSolo(null); }; col.append(b); }
  else if (mode === 'host') saveNow();
  const h = el('<button class="btn" id="eHome">' + icon('home') + 'Start screen</button>'); h.onclick = () => location.reload(); col.append(h);
}

// ---------- start ----------
let lobby;
function beginMatch() {
  lastEv = st.evSeq; V.fx = []; $('#ui').hidden = false; document.body.classList.add('inmatch'); shown = {}; updateHud(); layout();
  V.panY = V.maxPan; clampPan(); placeView(); // tall screens start looking at the south beach
  if (st.over) setTimeout(endScreen, 300);
}
function startSolo(resume) {
  mode = 'solo'; me = 'p1'; net = null; st = resume || R.newGame({ mode: 'solo' }); uiPause = false; backdrop = null;
  document.querySelectorAll('.screen').forEach((s) => s.remove()); beginMatch(); saveNow();
  if (!resume) toast('Tap open grass to build a tower', 'good');
}
async function startOnline(res) {
  roomInfo = { id: res.id || res.room.code, name: res.name }; me = res.me; mode = me === 'p1' ? 'host' : 'guest'; backdrop = null;
  try { const meta = await res.room.get('meta'); if (meta && mode === 'guest') partner = meta.host || ''; } catch (e) { /* ignore */ }
  let saved = null; try { saved = await res.room.get('st'); } catch (e) { /* offline */ }
  if (saved && saved.j) { try { st = JSON.parse(saved.j); } catch (e) { st = null; } }
  if (!st) { if (mode === 'host') st = R.newGame({ mode: 'online' }); else { try { const sn = await res.room.get('snap'); if (sn && sn.j) st = JSON.parse(sn.j); } catch (e) { /* wait */ } if (!st) st = R.newGame({ mode: 'online' }); } }
  startNet(); beginMatch(); if (mode === 'host') saveNow(); else net.push();
  toast('Co-op: you share the gold and the hall. Your towers have your name.', 'good');
}
(async () => {
  layout(); await loadArt(); buildHud();
  $('#boot').remove(); backdrop = makeBackdrop(); requestAnimationFrame(frame);
  lobby = createLobby({ db: DB_ROOT, gameKey: 'islandDefense', title: 'Island Defense', tagline: 'Build towers. Stop the raiders. Save your village.',
    rules: [{ icon: 'rocket', label: 'Raiders land' }, { icon: 'wrench', label: 'Build towers' }, { icon: 'zap', label: 'Upgrade' }, { icon: 'heart', label: 'Save the hall' }],
    note: 'Public game is 2-player co-op: you both defend one island.',
    icon, audio: sfx, toast: (m) => toast(m, 'bad'), minPlayers: 2, maxPlayers: 2, onBack: () => { location.href = '../'; } });
  const res = await lobby.start();
  if (res.bot) startSolo(res.resume); else await startOnline(res);
})();
// test hooks (used by tests/play.mjs and tests/online.mjs)
window.__id = { st: () => st, R, me: () => me, mode: () => mode, paused: () => (mode === 'solo' && uiPause) || netPause, set: (fn) => fn(st, R), cell: (c0, r) => toScreen((c0 + 0.5) * R.TILE, (r + 0.5) * R.TILE), at: (x, y) => toScreen(x, y), V, pan: (y) => { V.panY = y; clampPan(); placeView(); } };
