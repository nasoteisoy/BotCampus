// Dragon Rider: phone-first dragon flyer. Fly your dragon over the islands, take wild egg nests, hatch baby dragons, beat the rival rider.
// You are the gold dragon (blue ring = you). The rival rider is red. First rider with 5 baby dragons wins.
import { createLobby } from '../lobby-kit/lobby.js';
import { icon } from '../shared/icons.js';
import { DB_ROOT, stream, writer } from '../shared/net.js';
import * as R from './rules.js';
import { aiInput, newAiMem } from './ai.js';
import { G, initScreen, resize, present, buildWorld, loadArt, S, spriteURL, renderTop, renderAttract, toWorld, cssToBuf, icon24, nestPic, eggPic, dragonPic, babyPic, wildPic, shipPic, hatchPic, breathPic } from './gfx.js';
import { createSfx } from './sfx.js';

const sfx = createSfx();
const $ = (s, r = document) => r.querySelector(s);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GAMES = DB_ROOT + 'games/';
const UPG_NAME = { speed: 'Speed', fire: 'Flame', armor: 'Armor', hatch: 'Hatch' };
const SHOP = ['speed', 'fire', 'armor', 'hatch'];

// ---------- page ----------
document.body.innerHTML = '<canvas id="c"></canvas><div id="joyR"></div><div id="joyK"></div><div id="hurt"></div><div id="flash"></div><div id="ui" hidden></div><div id="toast"></div><div id="boot" class="screen"><div class="title">Dragon Rider</div><div class="dots"><span></span><span></span><span></span></div><div class="sub" id="bootMsg">Waking the dragons…</div></div>';
const cv = $('#c'); initScreen(cv);
addEventListener('resize', () => resize());
let toastT = 0;
function toast(msg, kind = '') { const t = $('#toast'); t.className = 'show ' + kind; t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 2200); }

// ---------- game state ----------
let st = null, me = 0, mode = 'solo', level = 'normal', aiMem = newAiMem(), hitStop = 0, lastEv = 0, over = false, roomInfo = null;
let uiPause = false, netPause = false;
const V = { me: 0, flip: false, camx: 512, camy: 800, shake: 0, now: 0, fx: [], flashes: [], sx: 0, sy: 0, oy: 0, hudTop: 0, hudBot: 0 };
const input = { dx: 0, dy: 0, on: false, fire: false, keys: {} };
let IMG = {};

// ---------- HUD ----------
function buildHud() {
  IMG = { egg: spriteURL(icon24('eggs'), 2), eggS: spriteURL(icon24('eggs'), 1), drag: spriteURL(icon24('dragons'), 2), rival: spriteURL(dragonPic('red'), 1), fire: spriteURL(icon24('fire'), 2),
    up: Object.fromEntries(['speed', 'fire', 'armor'].map((k) => [k, [spriteURL(icon24(k), 2), spriteURL(icon24(k, true), 2)]])) };
  IMG.up.hatch = [spriteURL(hatchPic('fire', 4), 2), spriteURL(hatchPic('fire', 0), 2)];
  const ui = $('#ui'); ui.innerHTML = '';
  ui.append(el(`<div id="top">
    <button class="tb gold" id="tEggs" aria-label="Eggs"><img src="${IMG.egg}" width="40" height="40" alt=""><span class="tc"><b id="eggs">0</b><span class="tl">Eggs</span></span></button>
    <button class="tb goal" id="tDrag" aria-label="Your dragons"><img src="${IMG.drag}" width="40" height="40" alt=""><span class="tc"><b id="drags">0/5</b><span class="tl">Your dragons</span></span></button>
    <button class="tb foe" id="tFoe" aria-label="Rival"><span class="tc"><b id="foeDr">0/5</b><span class="tl">Rival</span></span><img src="${IMG.rival}" width="44" height="44" alt=""></button>
  </div>`));
  ui.append(el(`<div id="bars"><button class="barb" id="hp" aria-label="Health"><span class="tl">Health</span><span class="hbar"><i class="ok" id="barHp"></i></span></button>
    <button class="barb" id="en" aria-label="Fire energy"><span class="tl">Fire</span><span class="hbar"><i class="en" id="barEn"></i></span></button></div>`));
  ui.append(el(`<div id="side">
    <button class="sb" id="bMenu">${icon('menu', 24)}<em>Menu</em></button>
    <button class="sb" id="bHelp">${icon('help', 24)}<em>Help</em></button>
    <button class="sb map" id="bMap"><canvas id="mini" width="66" height="96"></canvas><em>Map</em></button>
  </div>`));
  ui.append(el(`<button id="bBoost" aria-label="Breathe fire"><img src="${IMG.fire}" width="40" height="40" alt=""><em>Fire</em></button>`));
  const shop = el('<div id="shop"></div>');
  for (const k of SHOP) shop.append(el(`<button class="ub" data-k="${k}"><img src="${IMG.up[k][0]}" width="40" height="40" alt=""><em>${UPG_NAME[k]}</em><span class="cost"><img src="${IMG.eggS}" width="16" height="16" alt=""><b>0</b></span><span class="pips">${k === 'hatch' ? '' : '<i></i><i></i><i></i>'}</span></button>`));
  ui.append(shop);
  ui.append(el('<div id="banner"></div>'));
  $('#tEggs').onclick = () => openCard('eggs'); $('#tDrag').onclick = () => openCard('dragons'); $('#tFoe').onclick = () => openCard('rivalCount');
  $('#hp').onclick = () => openCard('health'); $('#en').onclick = () => openCard('energy');
  $('#bMap').onclick = () => openCard('map'); $('#bMenu').onclick = openMenu; $('#bHelp').onclick = openHelp;
  shop.querySelectorAll('.ub').forEach((b) => { b.onclick = () => { sfx.click(); openCard(b.dataset.k); }; });
  // Fire: hold to breathe. A short tap while nothing is in front also opens its card (once per match, so it never gets in the way).
  const bb = $('#bBoost');
  bb.addEventListener('pointerdown', (e) => { e.preventDefault(); sfx.unlock(); input.fire = true; bb.classList.add('on'); try { bb.setPointerCapture(e.pointerId); } catch (x) { /* */ } });
  const offF = () => { input.fire = false; bb.classList.remove('on'); };
  bb.addEventListener('pointerup', offF); bb.addEventListener('pointercancel', offF);
  bb.addEventListener('contextmenu', (e) => e.preventDefault());
}
let hudT = 0;
function updateHud() {
  const T = st.teams[me], j = st.dragons[me], Sx = R.stats(st, me);
  $('#eggs').textContent = T.bag.length; $('#drags').textContent = R.babiesOf(st, me) + '/' + R.GOAL; $('#foeDr').textContent = R.babiesOf(st, 1 - me) + '/' + R.GOAL;
  $('#barHp').style.width = (j.alive ? j.hp / Sx.maxHp * 100 : 0) + '%'; $('#hp').classList.toggle('low', j.alive && j.hp < Sx.maxHp * 0.35);
  $('#barEn').style.width = (j.alive ? j.en / R.EN_MAX * 100 : 0) + '%';
  document.querySelectorAll('.ub').forEach((b) => {
    const k = b.dataset.k, c = R.costOf(st, me, k), lv = k === 'hatch' ? 0 : T.up[k], can = c != null && T.bag.length >= c;
    const busy = k === 'hatch' && T.hatch;
    b.classList.toggle('max', c == null && !busy); b.classList.toggle('busy', !!busy); b.classList.toggle('poor', c != null && !can);
    b.querySelector('b').textContent = busy ? Math.ceil(R.HATCH_TIME - T.hatch.t) + 's' : c == null ? 'Max' : c;
    const im = b.querySelector('img'); const want = IMG.up[k][can || c == null ? 0 : 1]; if (im.getAttribute('src') !== want) im.src = want;
    if (k !== 'hatch') b.querySelectorAll('.pips i').forEach((p, i) => p.classList.toggle('on', i < lv));
  });
  drawMini();
}
function drawMini() {
  const m = $('#mini'); if (!m) return; const g = m.getContext('2d'), w = m.width, h = m.height, P = R.PLAY;
  const map = (x, y) => { let u = (x - P.x0) / (P.x1 - P.x0), v = (y - P.y0) / (P.y1 - P.y0); if (V.flip) { u = 1 - u; v = 1 - v; } return [u * w, v * h]; };
  g.fillStyle = '#1d4f9e'; g.fillRect(0, 0, w, h);
  const col = (o) => (o < 0 ? '#ead8a0' : o === me ? '#4aa3e6' : '#e03c32');
  R.HOMES.forEach((H, t) => { const [x, y] = map(H.x, H.y); g.fillStyle = '#55a83c'; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.strokeStyle = t === me ? '#4aa3e6' : '#e03c32'; g.lineWidth = 2; g.stroke(); });
  st.nests.forEach((I, i) => { const [x, y] = map(R.NESTS[i].x, R.NESTS[i].y); g.fillStyle = '#55a83c'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.fillStyle = col(I.owner); g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill(); });
  for (const e of st.eggs) { const [x, y] = map(e.x, e.y); g.fillStyle = '#ffd23c'; g.fillRect(x - 1.5, y - 1.5, 3, 3); }
  for (const a of st.hunters) { const [x, y] = map(a.x, a.y); g.fillStyle = '#e03c32'; g.fillRect(x - 2.5, y - 1.5, 5, 3); }
  if (st.wild.alive) { const [x, y] = map(st.wild.x, st.wild.y); g.fillStyle = '#8a58c8'; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); }
  st.dragons.forEach((j) => { if (!j.alive) return; const [x, y] = map(j.x, j.y); g.fillStyle = j.team === me ? '#ffffff' : '#ff8a70'; g.beginPath(); g.arc(x, y, j.team === me ? 3 : 2.5, 0, 7); g.fill(); if (j.team === me) { g.strokeStyle = '#4aa3e6'; g.lineWidth = 1.5; g.stroke(); } });
}

// ---------- tap cards: picture, one plain sentence, what it does for (green) and against (red) you, Read button ----------
const P = (sp, k = 2) => spriteURL(sp, k);
const upPic = (k) => (k === 'hatch' ? P(hatchPic('fire', 4), 3) : P(icon24(k), 3));
const CARDS = {
  you: () => ({ t: 'Your dragon', pic: P(dragonPic('gold'), 2), say: 'Drag to fly; hold Fire to breathe flames.', good: [{ ic: P(nestPic('fire', 0), 1), p: 'Takes nests' }, { ic: P(icon24('fire'), 1), p: 'Burns foes' }], bad: [{ ic: P(dragonPic('gold'), 1), p: 'Down for 4s' }, { ic: P(icon24('eggs'), 1), p: 'Drops an egg' }] }),
  foe: () => ({ t: 'Rival rider', pic: P(dragonPic('red'), 2), say: 'The red rider races you for nests and eggs.', good: [{ ic: P(icon24('eggs'), 1), p: 'Knock out: drops egg' }], bad: [{ ic: P(icon24('fire'), 1), p: 'Burns you' }, { ic: P(nestPic('fire', 3), 1), p: 'Steals nests' }] }),
  myBaby: (t) => ({ t: 'Your baby dragon', pic: P(babyPic(t || 'fire'), 4), say: 'It flies with you and breathes little flames.', good: [{ ic: P(icon24('dragons'), 1), p: 'Counts to 5' }, { ic: P(icon24('fire'), 1), p: 'Helps fight' }], bad: [{ ic: P(babyPic(t || 'fire'), 1), p: 'Lost if burned' }] }),
  foeBaby: (t) => ({ t: 'Rival baby dragon', pic: P(babyPic(t || 'fire'), 4), say: 'The rival\'s baby; it counts toward their win.', good: [{ ic: P(icon24('fire'), 1), p: 'Burn it: rival -1' }], bad: [{ ic: P(icon24('fire'), 1), p: 'Breathes at you' }] }),
  wild: () => ({ t: 'Wild dragon', pic: P(wildPic(), 2), say: 'It guards the middle nest and burns riders who come close.', good: [{ ic: P(icon24('eggs'), 1), p: 'Beat it: drops egg' }, { ic: P(nestPic('tide', 0), 1), p: 'Fast nest' }], bad: [{ ic: P(icon24('fire'), 1), p: 'Strong fire' }, { ic: P(wildPic(), 1), p: 'Back in 40s' }] }),
  hunter: () => ({ t: 'Egg hunter', pic: P(shipPic(), 3), say: 'Airship that sits on a taken nest and takes it back.', good: [{ ic: P(icon24('eggs'), 1), p: 'Burn it: drops egg' }], bad: [{ ic: P(nestPic('fire', 3), 1), p: 'Takes your nests' }] }),
  nest: (i) => { const I = st.nests[i ?? 0], M = R.NESTS[i ?? 0], o = I.owner, nm = { fire: 'Fire', moss: 'Moss', tide: 'Tide' }[M.type];
    return { t: (o === me ? 'Your ' : o < 0 ? 'Wild ' : 'Rival ') + nm.toLowerCase() + ' nest', pic: P(nestPic(M.type, o < 0 ? 0 : 3), 3), say: o === me ? 'Yours: it lays you an egg every ' + (M.guarded ? R.LAY_TIME_GUARDED : R.LAY_TIME) + ' seconds.' : 'Hover over it for 3 seconds to take its egg and the nest.',
      good: [{ ic: P(eggPic(M.type), 1), p: '+1 egg now' }, { ic: P(icon24('eggs'), 1), p: '+1 every ' + (M.guarded ? R.LAY_TIME_GUARDED : R.LAY_TIME) + 's' }], bad: M.guarded ? [{ ic: P(wildPic(), 1), p: 'Wild dragon guards' }] : [{ ic: P(shipPic(), 1), p: 'Hunters take it back' }] }; },
  home: (t) => ({ t: t === me ? 'Your home nest' : 'Rival home nest', pic: P(nestPic('fire', 3), 3), say: t === me ? 'Your eggs hatch here, and you heal while you fly over it.' : 'Where the rival\'s eggs hatch.', good: t === me ? [{ ic: icon('heart', 20), p: 'Heals you' }, { ic: P(hatchPic('fire', 4), 1), p: 'Hatches babies' }] : [], bad: t === me ? [] : [{ ic: P(hatchPic('fire', 4), 1), p: 'Rival babies' }] }),
  egg: (ty) => ({ t: 'Loose egg', pic: P(eggPic(ty || 'fire'), 4), say: 'Fly over it to grab it before it is gone.', good: [{ ic: P(icon24('eggs'), 1), p: '+1 egg' }], bad: [{ ic: icon('clock', 18), p: 'Gone in 25s' }] }),
  eggs: () => ({ t: 'Eggs', pic: P(icon24('eggs'), 4), say: 'Eggs from nests. Spend them on Hatch and upgrades.', good: [{ ic: upPic('hatch'), p: R.HATCH_COST + ' = baby dragon' }, { ic: P(icon24('speed'), 1), p: 'Buy upgrades' }], bad: [{ ic: P(dragonPic('gold'), 1), p: 'Knocked out: lose 1' }] }),
  dragons: () => ({ t: 'Your dragons', pic: P(icon24('dragons'), 4), say: 'Baby dragons flying with you. Get 5 to win.', good: [{ ic: icon('trophy', 20), p: '5 = you win' }], bad: [{ ic: P(icon24('fire'), 1), p: 'Burned = lost' }] }),
  rivalCount: () => ({ t: 'Rival dragons', pic: P(dragonPic('red'), 2), say: 'The rival\'s baby dragons. If they get 5, they win.', good: [{ ic: P(icon24('fire'), 1), p: 'Burn their babies' }], bad: [{ ic: icon('alert', 18), p: '5 = rival wins' }] }),
  health: () => ({ t: 'Health', pic: P(dragonPic('gold'), 2), say: 'How much fire you can take.', good: [{ ic: icon('heart', 20), p: 'Heal at home' }, { ic: P(icon24('armor'), 1), p: 'Armor adds more' }], bad: [{ ic: P(dragonPic('gold'), 1), p: 'Zero: down 4s' }] }),
  energy: () => ({ t: 'Fire energy', pic: P(icon24('fire'), 4), say: 'Breathing fire uses it up; it fills back when you stop.', good: [{ ic: P(icon24('fire'), 1), p: 'Refills itself' }], bad: [{ ic: icon('alert', 18), p: 'Empty: no fire' }] }),
  fireBtn: () => ({ t: 'Fire button', pic: P(breathPic(), 4), say: 'Hold it to breathe flames ahead of your dragon.', good: [{ ic: P(icon24('fire'), 1), p: 'Burns what is ahead' }], bad: [{ ic: icon('alert', 18), p: 'Uses fire energy' }] }),
  map: () => ({ t: 'Map', pic: null, svg: '<canvas id="bigMini" width="132" height="192"></canvas>', say: 'All nests: blue yours, red the rival\'s, tan wild.', good: [{ ic: P(nestPic('fire', 0), 1), p: 'Find wild nests' }], bad: [{ ic: P(shipPic(), 1), p: 'Red bars: hunters' }] }),
  speed: () => upCard('speed', 'Fly faster.', [{ ic: P(icon24('speed'), 1), p: '+15% speed' }], []),
  fire: () => upCard('fire', 'Hotter, longer flames for you and your babies.', [{ ic: P(icon24('fire'), 1), p: '+12 burn, longer' }], []),
  armor: () => upCard('armor', 'Take more fire.', [{ ic: icon('heart', 20), p: '+40 health' }, { ic: P(icon24('dragons'), 1), p: 'Tougher babies' }], []),
  hatch: () => ({ t: 'Hatch', pic: P(hatchPic('fire', 4), 3), say: 'Spend ' + R.HATCH_COST + ' eggs: one hatches at your home in ' + R.HATCH_TIME + ' seconds.', good: [{ ic: P(icon24('dragons'), 1), p: '+1 baby dragon' }], bad: [{ ic: icon('clock', 18), p: 'One at a time' }], buy: 'hatch' }),
};
function upCard(k, say, good, bad) { const lv = st.teams[me].up[k];
  return { t: UPG_NAME[k] + ' upgrade', pic: upPic(k), say, good, bad, lv, max: R.UPG[k].max, buy: k }; }
const chip = (c) => `${c.ic && c.ic.startsWith('<') ? c.ic : `<img src="${c.ic}" alt="">`}<span>${esc(c.p)}</span>`;
let cardOpen = null;
function speak(text) { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; speechSynthesis.speak(u); } catch (e) { /* no voice */ } }
function closeCard() { if (cardOpen) { cardOpen.remove(); cardOpen = null; } try { speechSynthesis.cancel(); } catch (e) { /* ignore */ } uiPause = !!document.querySelector('.screen.menu'); }
function openCard(key, arg) {
  closeCard(); const c = CARDS[key](arg); sfx.unlock(); input.fire = false;
  const lvl = c.max ? `<div class="lv">Level <b>${c.lv}</b> of ${c.max}<span class="pips">${Array.from({ length: c.max }, (_, i) => `<i class="${i < c.lv ? 'on' : ''}"></i>`).join('')}</span></div>` : '';
  const sh = el(`<div class="sheet" role="dialog"><div class="sh-pic">${c.pic ? `<img src="${c.pic}" alt="">` : c.svg}</div><div class="sh-body"><h3>${esc(c.t)}</h3><p>${esc(c.say)}</p>${lvl}
    <div class="chips">${c.good.map((g) => `<span class="chipg good">${chip(g)}</span>`).join('')}${c.bad.map((g) => `<span class="chipg bad">${chip(g)}</span>`).join('')}</div></div>
    <div class="sh-acts"><button class="btn" id="cRead">${icon('sound', 22)}<em>Read</em></button>${c.buy ? '<button class="btn primary" id="cBuy"></button>' : ''}<button class="btn" id="cClose">${icon('x', 22)}<em>Close</em></button></div></div>`);
  document.body.append(sh); cardOpen = sh; if (mode === 'solo') uiPause = true;
  $('#cRead', sh).onclick = () => speak(c.t + '. ' + c.say + (c.good.length ? ' Helps you: ' + c.good.map((g) => g.p).join(', ') + '.' : '') + (c.bad.length ? ' Watch out: ' + c.bad.map((g) => g.p).join(', ') + '.' : ''));
  $('#cClose', sh).onclick = () => { sfx.click(); closeCard(); };
  if (c.buy) {
    const b = $('#cBuy', sh);
    const paint = () => { const cc = R.costOf(st, me, c.buy), g = st.teams[me].bag.length; const nc = CARDS[key](arg); const lb = sh.querySelector('.lv b'); if (lb) lb.textContent = nc.lv; sh.querySelectorAll('.lv .pips i').forEach((p, i) => p.classList.toggle('on', i < nc.lv));
      if (cc == null) { b.innerHTML = c.buy === 'hatch' ? 'Hatching now…' : 'Maxed out'; b.disabled = true; } else if (g < cc) { b.disabled = false; b.innerHTML = `<img src="${IMG.eggS}" width="16" height="16" alt="">Need ${cc - g} more egg${cc - g > 1 ? 's' : ''}`; b.classList.add('poor'); } else { b.disabled = false; b.innerHTML = `<img src="${IMG.egg}" width="24" height="24" alt="">${c.buy === 'hatch' ? 'Hatch' : 'Buy'} · ${cc} eggs`; b.classList.remove('poor'); } };
    paint(); sh.paint = paint; b.onclick = () => { doBuy(c.buy); setTimeout(paint, 30); };
  }
  if (key === 'map') { const big = $('#bigMini', sh), m = $('#mini'); const draw = () => { if (!big.isConnected) return; drawMini(); const g = big.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(m, 0, 0, big.width, big.height); setTimeout(draw, 150); }; draw(); }
}
let pendingBuys = [];
function applyLocalBuy(s, k) { const T = s.teams[me], c = R.costOf(s, me, k); if (c == null || T.bag.length < c) return false; const sp = T.bag.splice(0, c); if (k === 'hatch') T.hatch = { type: sp[0], t: 0 }; else T.up[k]++; return true; }
function doBuy(k) {
  sfx.unlock();
  if (mode === 'guest') { const c = R.costOf(st, me, k); if (c == null) { sfx.no(); return false; } if (st.teams[me].bag.length < c) { sfx.no(); toast('Need ' + (c - st.teams[me].bag.length) + ' more eggs', 'bad'); return false; }
    pendingBuys.push({ s: Date.now() + pendingBuys.length, k }); applyLocalBuy(st, k); sfx.buy(); toast(k === 'hatch' ? 'An egg is hatching at home!' : UPG_NAME[k] + ' bought', 'good'); return true; }
  const r = R.buy(st, me, k);
  if (!r.ok) { sfx.no(); toast(r.why === 'eggs' ? 'Need ' + r.need + ' more egg' + (r.need > 1 ? 's' : '') : r.why === 'busy' ? 'An egg is already hatching' : 'Already at the top level', 'bad'); return false; }
  return true;
}

// ---------- menus ----------
function screen(cls = '') { const s = el(`<div class="screen ${cls}"></div>`); document.body.append(s); return s; }
function openMenu() {
  sfx.click(); closeCard(); if (mode === 'solo') uiPause = true;
  const s = screen('menu clear');
  s.append(el(`<div class="lk-h">${icon('menu', 26)}Menu</div>`));
  s.append(el(`<div class="col">
    <button class="btn primary" id="mRes">${icon('play')}Back to the game</button>
    <button class="btn" id="mHelp">${icon('help')}How to play</button>
    <button class="btn" id="mSnd">${icon(sfx.muted ? 'mute' : 'sound')}${sfx.muted ? 'Sound is off' : 'Sound is on'}</button>
    <button class="btn" id="mLeave">${icon('home')}${mode === 'solo' ? 'Save and leave' : 'Leave (the game is saved)'}</button></div>`));
  if (mode !== 'solo') s.append(el('<div class="sub">The match keeps going while this menu is open.</div>'));
  $('#mRes', s).onclick = () => { sfx.click(); s.remove(); uiPause = !!cardOpen; };
  $('#mHelp', s).onclick = () => { s.remove(); openHelp(); };
  $('#mSnd', s).onclick = () => { sfx.toggle(); s.remove(); openMenu(); };
  $('#mLeave', s).onclick = () => { saveNow(); setTimeout(() => location.reload(), 400); };
}
function openHelp() {
  sfx.click(); closeCard(); if (mode === 'solo') uiPause = true;
  const s = screen('menu help');
  const step = (pic, h, p) => `<div class="hstep"><img src="${pic}" alt=""><div><b>${h}</b><span>${p}</span></div></div>`;
  s.append(el(`<div class="hwrap"><div class="lk-h">${icon('help', 26)}How to play</div>
    ${step(P(dragonPic('gold'), 2), '1. Fly', 'Drag anywhere on the map to fly. Let go to hover. Hold the Fire button to breathe flames ahead.')}
    ${step(P(nestPic('fire', 0), 2), '2. Take nests', 'Hover over a wild nest for 3 seconds. You get its egg, and the nest keeps laying eggs for you.')}
    ${step(P(hatchPic('fire', 4), 2), '3. Hatch', 'Tap Hatch to spend ' + R.HATCH_COST + ' eggs. A baby dragon hatches at your home nest and flies with you.')}
    ${step(P(icon24('dragons'), 2), '4. Win', 'Have 5 baby dragons at once. If the red rival gets 5 first, they win.')}
    ${step(P(shipPic(), 1.5), 'Watch out', 'Egg-hunter airships take nests back. The purple wild dragon guards the middle nest. Burn them for a loose egg.')}
    <div class="sub">Tap anything below, or any piece on the map, to learn about it.</div><div class="hgrid"></div>
    <button class="btn primary" id="hBack">${icon('play')}Back to the game</button></div>`));
  const grid = $('.hgrid', s);
  const items = [['you', 'Your dragon'], ['foe', 'Rival'], ['myBaby', 'Baby dragon', 'fire'], ['nest', 'Nest', 0], ['home', 'Home nest', me], ['egg', 'Loose egg', 'moss'], ['wild', 'Wild dragon'], ['hunter', 'Egg hunter'], ['eggs', 'Eggs'], ['dragons', 'Dragons'], ['health', 'Health'], ['energy', 'Fire energy'], ['fireBtn', 'Fire button'], ['map', 'Map'], ['speed', 'Speed'], ['fire', 'Flame'], ['armor', 'Armor'], ['hatch', 'Hatch']];
  for (const [k, lab, arg] of items) { const c = CARDS[k](arg); const b = el(`<button class="htile">${c.pic ? `<img src="${c.pic}" alt="">` : c.svg.replace('id="bigMini"', '')}<em>${lab}</em></button>`); b.onclick = () => openCard(k, arg); grid.append(b); }
  $('#hBack', s).onclick = () => { sfx.click(); s.remove(); closeCard(); uiPause = false; };
}
function askLevel() {
  return new Promise((res) => {
    const s = screen();
    s.append(el('<div><div class="title">Dragon Rider</div><div class="sub">How strong should the rival be?</div></div>'));
    s.append(el(`<div class="col"><button class="btn primary" id="lvE">${icon('star')}<span class="lk-t">Easy<small>The rival is slow to hatch and fight</small></span></button>
      <button class="btn" id="lvN">${icon('zap')}<span class="lk-t">Normal<small>The rival races for nests and hatches fast</small></span></button>
      <button class="btn" id="lvB">${icon('back')}Back</button></div>`));
    $('#lvE', s).onclick = () => { sfx.click(); s.remove(); res('easy'); }; $('#lvN', s).onclick = () => { sfx.click(); s.remove(); res('normal'); }; $('#lvB', s).onclick = () => location.reload();
  });
}
function endScreen() {
  const won = st.over.winner === me; (won ? sfx.win : sfx.lose)();
  closeCard(); document.querySelectorAll('.screen.menu').forEach((s) => s.remove());
  const T = st.teams[me], mins = Math.floor(st.t / 60), secs = Math.floor(st.t % 60);
  const s = screen('end');
  s.append(el(`<div><img src="${won ? P(babyPic('fire'), 4) : P(dragonPic('red'), 2)}" alt="" class="endpic"><div class="title ${won ? '' : 'lose'}">${won ? 'You win!' : 'Rival wins'}</div><div class="sub">${won ? 'You raised 5 baby dragons.' : 'The red rider raised 5 baby dragons first.'}</div></div>`));
  s.append(el(`<div class="stats"><div><b>${mins}:${String(secs).padStart(2, '0')}</b><span>Time</span></div><div><b>${st.nests.filter((i) => i.owner === me).length}/5</b><span>Nests</span></div><div><b>${T.found}</b><span>Eggs found</span></div><div><b>${T.hatched}</b><span>Hatched</span></div></div>`));
  const col = el('<div class="col"></div>'); s.append(col);
  if (mode === 'solo') { const b = el(`<button class="btn primary" id="eAgain">${icon('repeat')}Play again</button>`); b.onclick = () => { s.remove(); startSolo(null, level); }; col.append(b); }
  const h = el(`<button class="btn" id="eHome">${icon('home')}Start screen</button>`); h.onclick = () => location.reload(); col.append(h);
}

// ---------- input: drag anywhere to fly (let go to hover), quick tap to inspect ----------
let drag = null;
const ring = $('#joyR'), knob = $('#joyK');
cv.addEventListener('pointerdown', (e) => { if (drag) return; sfx.unlock(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* */ } });
cv.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return; let dx = e.clientX - drag.x, dy = e.clientY - drag.y; const l = Math.hypot(dx, dy);
  if (!drag.moved && l > 10) { drag.moved = true; ring.style.display = knob.style.display = 'block'; ring.style.left = drag.x + 'px'; ring.style.top = drag.y + 'px'; }
  if (!drag.moved) return; const M = 48; if (l > M) { dx *= M / l; dy *= M / l; } input.dx = dx / M; input.dy = dy / M; input.on = true; knob.style.left = (drag.x + dx) + 'px'; knob.style.top = (drag.y + dy) + 'px';
});
const dragEnd = (e) => { if (!drag || e.pointerId !== drag.id) return; const tap = !drag.moved && performance.now() - drag.t < 450; const x = drag.x, y = drag.y; drag = null; input.on = false; input.dx = input.dy = 0; ring.style.display = knob.style.display = 'none'; if (tap && e.type === 'pointerup') pick(x, y); };
cv.addEventListener('pointerup', dragEnd); cv.addEventListener('pointercancel', dragEnd);
addEventListener('keydown', (e) => { input.keys[e.code] = 1; });
addEventListener('keyup', (e) => { input.keys[e.code] = 0; });
function pick(cx, cy) {
  if (!st || over) return;
  const [bx, by] = cssToBuf(cx, cy), [wx, wy] = toWorld(V, bx, by); let best = null, bd = 1e9;
  const tryIt = (x, y, r, key, arg) => { const d = Math.hypot(x - wx, y - wy); if (d < r && d < bd) { bd = d; best = [key, arg]; } };
  for (const j of st.dragons) if (j.alive) tryIt(j.x, j.y, 38, j.team === me ? 'you' : 'foe');
  for (const b of st.babies) tryIt(b.x, b.y, 20, b.team === me ? 'myBaby' : 'foeBaby', b.type);
  for (const a of st.hunters) tryIt(a.x, a.y, 24, 'hunter');
  if (st.wild.alive) tryIt(st.wild.x, st.wild.y, 42, 'wild');
  for (const e of st.eggs) tryIt(e.x, e.y, 16, 'egg', e.type);
  st.nests.forEach((I, i) => tryIt(R.NESTS[i].x, R.NESTS[i].y, 26, 'nest', i));
  R.HOMES.forEach((H, t) => tryIt(H.x, H.y, 30, 'home', t));
  if (best) { sfx.click(); openCard(best[0], best[1]); }
}
function localInput() {
  const k = input.keys; let ix = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), iy = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
  ix += input.dx; iy += input.dy; const fire = input.fire || !!k.Space;
  if (Math.hypot(ix, iy) < 0.15) return { fire };
  return V.flip ? { ax: -ix, ay: -iy, fire } : { ax: ix, ay: iy, fire };
}

// ---------- events -> feel ----------
function shakeAdd(a) { V.shake = Math.min(7, V.shake + a); }
function pulse(id) { const h = document.getElementById(id); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); }
const burst = (x, y, n, sp, k = 'spark', life = 0.3) => { for (let i = 0; i < n; i++) V.fx.push({ k, x, y, vx: (Math.random() - 0.5) * sp, vy: (Math.random() - 0.5) * sp, t: 0, life }); };
function onEvents() {
  const near = (x, y, r = 220) => Math.hypot(x - V.camx, y - V.camy) < r;
  for (const e of st.ev) {
    if (e.id <= lastEv) continue; lastEv = e.id;
    if (e.k === 'breath') { if (near(e.x, e.y)) sfx.breath(e.team === me); }
    else if (e.k === 'hit') {
      V.fx.push({ k: 'puff', x: e.x + (Math.random() - 0.5) * 8, y: e.y + (Math.random() - 0.5) * 8, t: 0, life: 0.38 }); burst(e.x, e.y, 5, 110, 'ember', 0.3);
      if (e.tm === me && e.on === 'dragon') { shakeAdd(2.2); pulse('hurt'); sfx.hurt(); try { navigator.vibrate && navigator.vibrate(18); } catch (x) { /* */ } }
      else if (near(e.x, e.y)) sfx.hit();
    } else if (e.k === 'boom') {
      V.fx.push({ k: 'puff', x: e.x, y: e.y, t: 0, life: 0.4, big: true });
      if (e.big > 0) for (let i = 0; i < (e.big > 1 ? 6 : 3); i++) V.fx.push({ k: 'puff', x: e.x + (Math.random() - 0.5) * 34, y: e.y + (Math.random() - 0.5) * 34, t: -i * 0.09, life: 0.4, big: e.big > 1 });
      burst(e.x, e.y, e.big ? 16 : 7, 220, 'ember', 0.45); burst(e.x, e.y, e.big ? 8 : 3, 30, 'smoke', 1);
      if (near(e.x, e.y, 300)) { shakeAdd(e.big > 1 ? 7 : e.big ? 4.5 : 1.8); sfx.boom(e.big > 0); }
      if (e.on === 'dragon' && e.team !== me) { if (mode === 'solo') hitStop = 0.08; pulse('flash'); toast('Rival knocked out!', 'good'); }
      if (e.on === 'dragon' && e.team === me) toast('You were knocked out. Back in 4 seconds.', 'bad');
      if (e.on === 'baby') toast(e.team === me ? 'You lost a baby dragon' : 'Rival lost a baby dragon', e.team === me ? 'bad' : 'good');
      if (e.on === 'hunter' && e.by === me) toast('Egg hunter down! Grab the egg', 'good');
      if (e.on === 'wild') { toast(e.by === me ? 'You beat the wild dragon! Grab the egg' : 'The wild dragon fell', e.by === me ? 'good' : ''); if (e.by === me && mode === 'solo') hitStop = 0.1; }
    } else if (e.k === 'cap') {
      V.fx.push({ k: 'ring', x: e.x, y: e.y, t: 0, life: 0.6, c: e.team === me ? 5 : 26 }); sfx.capture(e.team === me);
      if (e.team === me) { V.fx.push({ k: 'egg', type: R.NESTS[e.i].type, x: e.x, y: e.y - 6, t: 0, life: 0.7 }); shakeAdd(1.5); }
      toast(e.team === me ? 'Nest taken! +1 egg' : e.was === me ? 'The rival took your nest!' : 'The rival took a nest', e.team === me ? 'good' : 'bad');
    } else if (e.k === 'lay') { if (e.team === me) { sfx.coin(); if (near(e.x, e.y, 300)) V.fx.push({ k: 'egg', type: R.NESTS[e.i].type, x: e.x, y: e.y - 6, t: 0, life: 0.7 }); } }
    else if (e.k === 'grab') { if (e.team === me) { sfx.coin(); toast('+1 egg', 'good'); } V.fx.push({ k: 'ring', x: e.x, y: e.y, t: 0, life: 0.35, c: 5 }); }
    else if (e.k === 'steal') { sfx.capture(false); V.fx.push({ k: 'ring', x: e.x, y: e.y, t: 0, life: 0.6, c: 26 }); if (e.was === me) toast('Egg hunters took your nest back!', 'bad'); }
    else if (e.k === 'hunterIn') { if (st.nests.some((n) => n.owner === me)) toast('Egg hunters are coming for your nests', 'bad'); }
    else if (e.k === 'hatchStart') { if (e.team === me && mode !== 'guest') { sfx.buy(); toast('An egg is hatching at home!', 'good'); } }
    else if (e.k === 'hatch') { const H = R.HOMES[e.team]; V.fx.push({ k: 'ring', x: H.x, y: H.y, t: 0, life: 0.6, c: e.team === me ? 10 : 26 }); burst(H.x, H.y, 10, 120, 'spark', 0.4);
      if (e.team === me) { sfx.chime(); toast('A baby dragon hatched!', 'good'); } else toast('The rival hatched a baby dragon', 'bad'); }
    else if (e.k === 'buy') { if (e.team === me && mode !== 'guest') { sfx.buy(); toast(UPG_NAME[e.u] + ' level ' + st.teams[me].up[e.u], 'good'); } }
    else if (e.k === 'wildBack') { if (near(R.NESTS[2].x, R.NESTS[2].y, 300)) toast('The wild dragon is back', 'bad'); }
    else if (e.k === 'win') { if (!over) { over = true; saveNow(); setTimeout(endScreen, 1700); } }
  }
}
function stepFx(dt) {
  V.shake = Math.max(0, V.shake - dt * 18);
  for (const f of V.fx) { f.t += dt; if (f.t > 0 && f.vx !== undefined) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.92; f.vy *= 0.92; } }
  V.fx = V.fx.filter((f) => f.t < f.life); if (V.fx.length > 400) V.fx.splice(0, V.fx.length - 400);
  for (const j of st.dragons) if (j.alive && j.hp < R.stats(st, j.team).maxHp * 0.35 && Math.random() < 0.3) V.fx.push({ k: 'smoke', x: j.x - Math.sin(j.h) * 10, y: j.y + Math.cos(j.h) * 10, vx: 0, vy: 0, t: 0, life: 0.8 });
  // embers off a breathing dragon's flame
  for (const j of st.dragons) if (j.alive && j.fire && Math.random() < 0.6) { const d = 20 + Math.random() * 40; V.fx.push({ k: 'ember', x: j.x + Math.sin(j.h) * d, y: j.y - Math.cos(j.h) * d, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, t: 0, life: 0.3 }); }
}

// ---------- online: host runs the match, guest flies its own dragon and sends it ----------
let net = null;
function snapJSON() { return JSON.stringify(st, (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 100) / 100 : v)); }
function startNet() {
  const base = GAMES + roomInfo.id;
  net = { guestIn: null, recvAt: 0, snapAt: 0, gotSnap: false, sendT: 0, touchT: 0 };
  if (mode === 'host') {
    net.sendSnap = writer(base + '/snap.json'); net.save = writer(base + '/st.json');
    net.stop = stream(base + '/in/p2.json', (m) => { if (m && typeof m === 'object' && m.at) { net.guestIn = m; net.recvAt = Date.now(); } });
  } else {
    net.sendIn = writer(base + '/in/p2.json');
    net.stop = stream(base + '/snap.json', (m) => { if (m && m.j) applySnap(m.j); });
  }
}
function applySnap(j) {
  let s; try { s = JSON.parse(j); } catch (e) { return; }
  const mine = st && st.dragons[me], sj = s.dragons[me];
  if (mine && mine.alive && sj.alive && sj.life === mine.life) for (const f of ['x', 'y', 'h', 'turn', 'speed']) sj[f] = mine[f];
  pendingBuys = pendingBuys.filter((b) => b.s > (s.teams[me].buyAck || 0));
  for (const b of pendingBuys) applyLocalBuy(s, b.k);
  if (!net.gotSnap) { lastEv = s.evSeq; net.gotSnap = true; }
  st = s; net.snapAt = Date.now();
}
function hostRemoteInput() {
  const g = net.guestIn; if (!g || !g.at) return {};
  const j = st.dragons[1];
  if (g.buys) for (const b of Object.values(g.buys)) if (b && b.s > (st.teams[1].buyAck || 0)) { R.buy(st, 1, b.k); st.teams[1].buyAck = b.s; }
  if (g.life !== j.life || !j.alive) return {};
  const age = Math.min(0.3, (Date.now() - net.recvAt) / 1000);
  return { remote: { x: g.x + Math.sin(g.h) * g.speed * age, y: g.y - Math.cos(g.h) * g.speed * age, h: g.h, turn: g.turn, speed: g.speed, fire: !!g.fire } };
}
function guestStep(dt) {
  st.t += dt;
  const j = st.dragons[me]; if (j.alive) { const inp = localInput(); R.flyDragon(j, inp, R.stats(st, me), dt); j.fire = !!inp.fire && j.en > 0; }
  const o = st.dragons[1 - me]; if (o.alive) { o.h += (o.turn || 0) * 3 * dt; o.x += Math.sin(o.h) * o.speed * dt; o.y -= Math.cos(o.h) * o.speed * dt; }
  for (const b of st.babies) { b.h += (b.turn || 0) * 3.6 * dt; b.x += Math.sin(b.h) * b.speed * dt; b.y -= Math.cos(b.h) * b.speed * dt; }
}
function netTick(dt) {
  const now = Date.now();
  if (mode === 'host') {
    netPause = !st.over && (!net.guestIn || now - net.recvAt > 6000);
    if ((net.sendT -= dt) <= 0) { net.sendT = 0.12; net.sendSnap({ j: snapJSON(), at: now }); }
  } else {
    netPause = !st.over && (!net.gotSnap || now - net.snapAt > 6000);
    if ((net.sendT -= dt) <= 0) { net.sendT = 0.1; const j = st.dragons[me]; net.sendIn({ x: +j.x.toFixed(1), y: +j.y.toFixed(1), h: +j.h.toFixed(3), turn: +(j.turn || 0).toFixed(2), speed: +j.speed.toFixed(1), fire: !!localInput().fire, life: j.life, buys: pendingBuys.slice(-6), at: now }); }
  }
  if ((net.touchT -= dt) <= 0) { net.touchT = 30; lobby.touch(roomInfo.id, roomInfo.name, me === 0 ? 'p1' : 'p2'); }
  const bn = $('#banner'); bn.textContent = netPause ? (mode === 'host' ? 'Waiting for the other rider…' : 'Waiting for the host…') : ''; bn.classList.toggle('show', netPause);
}
let saveT = 3;
function label() { return 'Min ' + Math.floor(st.t / 60) + ' · ' + R.babiesOf(st, 0) + '-' + R.babiesOf(st, 1) + ' dragons' + (mode === 'solo' ? ' · ' + (level === 'easy' ? 'Easy' : 'Normal') : ''); }
function saveNow() {
  if (!st) return;
  if (mode === 'solo') { if (st.over) lobby.clearSolo(); else lobby.saveSolo(JSON.parse(snapJSON()), { label: label() }); }
  else if (mode === 'host' && net) { net.save({ j: snapJSON(), label: label(), over: !!st.over, at: Date.now() }); if (st.over) lobby.endGame(); }
}

addEventListener('pagehide', () => saveNow()); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveNow(); });
// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; V.now = now;
  if (st) {
    if (mode === 'guest') { netTick(dt); if (!netPause) guestStep(dt); }
    else {
      if (mode === 'host') netTick(dt);
      const paused = (mode === 'solo' && uiPause) || (mode === 'host' && netPause);
      if (!paused) {
        if (hitStop > 0) hitStop -= dt;
        else { const mineIn = localInput(), other = mode === 'solo' ? aiInput(st, 1, level, aiMem, dt) : hostRemoteInput(); R.tick(st, dt, me === 0 ? [mineIn, other] : [other, mineIn]); }
        if ((saveT -= dt) <= 0) { saveT = 3; saveNow(); }
      }
    }
    onEvents(); stepFx(dt);
    const j = st.dragons[me], home = R.HOMES[me];
    const tx = j.alive ? j.x + Math.sin(j.h) * Math.min(30, j.speed * 0.35) : home.x, ty = j.alive ? j.y - Math.cos(j.h) * Math.min(30, j.speed * 0.35) : home.y, k = Math.min(1, dt * 5);
    V.camx += (tx - V.camx) * k; V.camy += (ty - V.camy) * k;
    const kb = G.H / innerHeight, topEl = document.getElementById('top'), bars = document.getElementById('bars'), shop = document.getElementById('shop');
    V.hudTop = Math.round(Math.max(topEl ? topEl.getBoundingClientRect().bottom : 0, bars ? bars.getBoundingClientRect().bottom : 0) * kb);
    V.hudBot = Math.round(shop ? shop.getBoundingClientRect().height * kb : 0);
    V.oy = Math.round((V.hudTop - V.hudBot) / 2);
    const sg = V.flip ? -1 : 1, halfTop = G.H / 2 + V.oy - V.hudTop, halfBot = G.H / 2 - V.oy - V.hudBot;
    if (sg > 0) { V.camy = Math.max(V.camy, R.PLAY.y0 - 30 - halfTop); V.camy = Math.min(V.camy, R.PLAY.y1 + 30 + halfBot); }
    else { V.camy = Math.min(V.camy, R.PLAY.y1 + 30 + halfTop); V.camy = Math.max(V.camy, R.PLAY.y0 - 30 - halfBot); }
    // HUD panels over the play area (mini map), in buffer px, so enemies hidden under them get an edge arrow
    const mini = document.getElementById('bMap'); const mr = mini && mini.offsetParent ? mini.getBoundingClientRect() : null;
    V.panels = mr ? [[mr.left * kb, mr.top * kb, mr.right * kb, mr.bottom * kb]] : [];
    // keep wild dragons and airships out of the top HUD band: nudge the camera up so a nearby one drops below the band,
    // as long as your dragon stays in the free area (far ones stay hidden and get an edge arrow instead)
    if (sg > 0 && st) {
      const foes = st.hunters.concat(st.wild.alive ? [st.wild] : []); let need = 0;
      for (const f of foes) { const sx = G.W / 2 + (f.x - V.camx), sy = G.H / 2 + (f.y - V.camy) + V.oy; if (sx < -20 || sx > G.W + 20) continue;
        const lim = V.hudTop + 34; if (sy < lim && f.y > V.camy - (G.H / 2 + V.oy) - 10) need = Math.max(need, lim - sy); }
      if (need > 0) { const py = G.H / 2 + (j.y - V.camy) + V.oy, room = Math.max(0, G.H - V.hudBot - 50 - py); V.camy -= Math.min(need, room); }
    }
    renderTop(st, V); present();
    if ((hudT -= dt) <= 0) { hudT = 0.12; updateHud(); if (cardOpen && cardOpen.paint) cardOpen.paint(); }
  }
  if (!st) { if (!backdrop) backdrop = makeBackdrop(); backdrop.now = now; backdrop.st.t += 0.016; backdrop.st.dragons.forEach((d) => { d.h += 0.006; d.x += Math.sin(d.h) * 0.5; d.y -= Math.cos(d.h) * 0.5; d.speed = 40; }); renderAttract(backdrop); present(); }
  requestAnimationFrame(frame);
}
let backdrop = null;
function makeBackdrop() {
  const b = R.newGame({ mode: 'solo' });
  b.nests[0].owner = 0; b.nests[3].owner = 1; b.nests[2].cap = 0; b.nests[2].p = 0.6;
  b.dragons[0].x = 470; b.dragons[0].y = 560; b.dragons[0].h = 0.4; b.dragons[1].x = 600; b.dragons[1].y = 470; b.dragons[1].h = 3.6;
  return { st: b, me: 0, flip: false, camx: 512, camy: 530, shake: 0, now: 0, fx: [], flashes: [], sx: 0, sy: 0 };
}

// ---------- start ----------
let lobby;
function beginMatch() {
  V.me = me; V.flip = me === 1; const j = st.dragons[me]; V.camx = j.x; V.camy = j.y; lastEv = st.evSeq; over = !!st.over;
  $('#ui').hidden = false; updateHud();
  document.body.classList.add('inmatch');
  if (st.over) setTimeout(endScreen, 300);
}
function startSolo(resume, lv) {
  mode = 'solo'; me = 0; aiMem = newAiMem(); level = lv || (resume && resume.level) || 'normal';
  st = resume || R.newGame({ level, mode: 'solo', seed: Math.floor(Math.random() * 1e9) }); st.level = level; over = false; uiPause = false;
  document.querySelectorAll('.screen').forEach((s) => s.remove()); beginMatch(); saveNow();
  if (!resume) toast('Drag to fly. Hover over a nest to take it!');
}
async function startOnline(res) {
  roomInfo = { id: res.id || res.room.code, name: res.name }; me = res.me === 'p1' ? 0 : 1; mode = me === 0 ? 'host' : 'guest';
  let saved = null; try { saved = await res.room.get('st'); } catch (e) { /* offline */ }
  if (saved && saved.j) { try { st = JSON.parse(saved.j); } catch (e) { st = null; } }
  if (!st) st = R.newGame({ mode: 'online', seed: Math.floor(Math.random() * 1e9) });
  startNet(); beginMatch(); if (mode === 'host') saveNow();
  toast('You are the gold dragon. Drag to fly!');
}
(async () => {
  await loadArt(); await new Promise((r) => setTimeout(r, 20)); buildWorld(); buildHud();
  $('#boot').remove(); requestAnimationFrame(frame);
  lobby = createLobby({ db: DB_ROOT, gameKey: 'dragonRider', title: 'Dragon Rider', tagline: 'Take egg nests, hatch 5 baby dragons',
    rules: [{ icon: 'nest', label: 'Take nests' }, { icon: 'egg', label: 'Get eggs' }, { icon: 'hatch', label: 'Hatch' }, { icon: 'trophy', label: '5 dragons win' }],
    icon, audio: sfx, toast: (m) => toast(m, 'bad'), minPlayers: 2, maxPlayers: 2, onBack: () => { location.href = '../'; } });
  const res = await lobby.start();
  if (res.bot) { if (res.resume) startSolo(res.resume); else { const lv = await askLevel(); startSolo(null, lv); } }
  else await startOnline(res);
})();
window.__where = (x, y) => { const s = V.flip ? -1 : 1, bx = G.W / 2 + s * (x - V.camx), by = G.H / 2 + s * (y - V.camy), r = cv.getBoundingClientRect(); return [bx / G.W * r.width, by / G.H * r.height]; };
window.__dr = { st: () => st, me: () => me, mode: () => mode, R, buy: (k) => doBuy(k), set: (fn) => fn(st, R), paused: () => uiPause || netPause, openCard };
