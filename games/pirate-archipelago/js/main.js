// Pirate Archipelago: phone-first 1v1 pirate sea battle. Blue (you) vs Red. Sail between islands, fire broadsides, take ports for gold,
// upgrade your fleet, sink the two Red forts and take the Red home port.
import { createLobby } from '../lobby-kit/lobby.js';
import { icon } from '../shared/icons.js';
import { DB_ROOT, stream, writer } from '../shared/net.js';
import * as R from './rules.js';
import { aiInput, newAiMem } from './ai.js';
import { G, initScreen, resize, present, buildWorld, loadArt, S, spriteURL, renderTop, renderAttract, toWorld, cssToBuf, frameAt, iconOf, isWater, BOAT_SCALE } from './gfx.js';
import { createSfx } from './sfx.js';

const sfx = createSfx();
const $ = (s, r = document) => r.querySelector(s);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GAMES = DB_ROOT + 'games/';
const UPG_NAME = { sails: 'Sails', cannons: 'Cannons', armor: 'Armor', crew: 'Crew', ship: 'Ship' };

document.body.innerHTML = '<canvas id="c"></canvas><div id="joyR"></div><div id="joyK"></div><div id="hurt"></div><div id="flash"></div><div id="ui" hidden></div><div id="toast"></div><div id="boot" class="screen"><div class="title">Pirate Archipelago</div><div class="dots"><span></span><span></span><span></span></div><div class="sub" id="bootMsg">Raising the islands…</div></div>';
const cv = $('#c'); initScreen(cv);
addEventListener('resize', () => resize());
let toastT = 0;
function toast(msg, kind = '') { const t = $('#toast'); t.className = 'show ' + kind; t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 2200); }

// ---------- state ----------
let st = null, me = 0, mode = 'solo', level = 'normal', aiMem = newAiMem(), hitStop = 0, lastEv = 0, over = false, roomInfo = null;
let uiPause = false, netPause = false;
const V = { me: 0, flip: false, camx: 512, camy: 800, shake: 0, now: 0, fx: [], flashes: [], sx: 0, sy: 0, target: null };
const input = { dx: 0, dy: 0, fire: null, keys: {} };
let IMG = {};
const wakeLast = new Map();

// ---------- pictures ----------
const shipPic = (c, sc = 2) => spriteURL(frameAt(S['ship_' + c], 0), sc);
const sloopPic = (c, sc = 2) => spriteURL(frameAt(S['sloop_' + c], 0), sc);
const portPic = (row, sc = 1.5) => spriteURL(S.port[row * S.port.cols], sc);
const fortPic = (row, sc = 2) => spriteURL(frameAt(S.fort, 0, row), sc);
const upPic = (k, offd = false, sc = 2) => spriteURL(iconOf(k, offd), sc);
const goldPic = (sc = 1) => spriteURL(iconOf('gold'), sc);
const chestPic = (sc = 2) => spriteURL(S.chest[0], sc);

// ---------- HUD ----------
function buildHud() {
  IMG = { gold: goldPic(1), goldS: spriteURL(iconOf('gold'), 1), up: Object.fromEntries(R.UPG_KEYS.map((k) => [k, [upPic(k), upPic(k, true)]])), cannon: upPic('cannons'), you: shipPic('blue', 1), foe: shipPic('red', 1), fortR: fortPic(2, 1) };
  const ui = $('#ui'); ui.innerHTML = '';
  ui.append(el(`<div id="top">
    <button class="tb gold" id="tGold" aria-label="Gold"><img src="${IMG.gold}" width="28" height="28" alt=""><span class="tc"><b id="gold">0</b><span class="tl">Gold <em id="inc"></em></span></span></button>
    <button class="tb" id="tYou" aria-label="Your ship"><img src="${IMG.you}" width="40" height="40" alt=""><span class="tc"><span class="tl">Your ship</span><span class="hbar"><i class="me" id="barMe"></i></span></span></button>
    <button class="tb foe" id="tFoe" aria-label="Red ship"><span class="tc"><span class="tl">Red ship</span><span class="hbar"><i class="foe" id="barFoe"></i></span></span><img src="${IMG.foe}" width="40" height="40" alt=""></button>
  </div>`));
  ui.append(el(`<button id="goal" aria-label="Goal"><img src="${IMG.fortR}" width="34" height="34" alt=""><span class="tc"><span class="tl">Goal</span><b id="goalTxt">Sink 2 Red forts</b></span></button>`));
  ui.append(el(`<div id="side">
    <button class="sb" id="bMenu">${icon('menu', 24)}<em>Menu</em></button>
    <button class="sb" id="bHelp">${icon('help', 24)}<em>Help</em></button>
    <button class="sb map" id="bMap"><canvas id="mini" width="66" height="96"></canvas><em>Map</em></button>
  </div>`));
  for (const s of ['L', 'R']) ui.append(el(`<button class="fire" id="fire${s}" aria-label="Fire ${s === 'L' ? 'left' : 'right'}"><span class="rl"></span><span class="fi">${s === 'L' ? '<svg class="fa" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#ffd23c" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H5M11 6l-6 6 6 6"/></svg>' : '<svg class="fa" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#ffd23c" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 6l6 6-6 6"/></svg>'}<img src="${IMG.cannon}" width="40" height="40" alt=""></span><em>Fire ${s === 'L' ? 'left' : 'right'}</em></button>`));
  const shop = el('<div id="shop"></div>');
  for (const k of R.UPG_KEYS) shop.append(el(`<button class="ub" data-k="${k}"><img src="${IMG.up[k][0]}" width="44" height="44" alt=""><em>${UPG_NAME[k]}</em><span class="cost"><img src="${IMG.goldS}" width="14" height="14" alt=""><b>0</b></span><span class="pips"><i></i><i></i><i></i></span></button>`));
  ui.append(shop);
  ui.append(el('<div id="banner"></div>'));
  ui.append(el('<button id="chestMark" hidden aria-label="Chest"><span class="ca"></span><img src="' + chestPic(1) + '" alt=""><em>Chest</em></button>'));
  $('#chestMark').onclick = () => { sfx.click(); openCard('chest'); };
  $('#tYou').onclick = () => openCard('hull'); $('#tFoe').onclick = () => openCard('foe'); $('#tGold').onclick = () => openCard('gold'); $('#goal').onclick = () => openCard('goal');
  $('#bMap').onclick = () => openCard('map'); $('#bMenu').onclick = openMenu; $('#bHelp').onclick = openHelp;
  shop.querySelectorAll('.ub').forEach((b) => { b.onclick = () => { sfx.click(); openCard(b.dataset.k); }; });
  // Fire buttons: a tap fires that side; holding one for half a second opens its card instead
  for (const s of ['L', 'R']) {
    const b = $('#fire' + s); let hold = 0, held = false;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); sfx.unlock(); held = false; clearTimeout(hold); hold = setTimeout(() => { held = true; openCard('fire'); }, 550); b.classList.add('on'); });
    const up = (e) => { clearTimeout(hold); b.classList.remove('on'); if (e.type === 'pointerup' && !held) input.fire = s; };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
// which ship side a screen button means: "Fire left" fires the side that faces the left of the screen
function sideFor(btn, j) { const s = V.flip ? -1 : 1, portX = s * -Math.cos(j.h); return btn === 'L' ? (portX <= 0 ? 'L' : 'R') : (portX <= 0 ? 'R' : 'L'); }
let hudT = 0;
function updateHud() {
  const T = st.teams[me], j = st.ships[me], Sx = R.stats(st, me), f = st.ships[1 - me], Sf = R.stats(st, 1 - me);
  $('#gold').textContent = Math.floor(T.gold); $('#inc').textContent = '+' + R.income(st, me) + '/s';
  $('#barMe').style.width = (j.alive ? j.hp / Sx.maxHp * 100 : 0) + '%'; $('#barFoe').style.width = (f.alive ? f.hp / Sf.maxHp * 100 : 0) + '%';
  $('#tYou').classList.toggle('low', j.alive && j.hp < Sx.maxHp * 0.35);
  const left = R.fortsLeft(st, 1 - me); $('#goalTxt').textContent = left ? 'Sink ' + left + ' Red fort' + (left > 1 ? 's' : '') : 'Take Red home port';
  $('#goal').classList.toggle('ready', !left);
  for (const s of ['L', 'R']) { const b = $('#fire' + s); const side = j.alive ? sideFor(s, j) : s, cd = j.alive ? (side === 'L' ? j.cdL : j.cdR) : Sx.reload; const pct = Math.max(0, 1 - cd / Sx.reload);
    b.style.setProperty('--p', (pct * 100).toFixed(0) + '%'); b.classList.toggle('ready', j.alive && cd <= 0); b.classList.toggle('aim', j.alive && cd <= 0 && !!R.broadsideTarget(st, me, j.x, j.y, j.h, side)); }
  document.querySelectorAll('.ub').forEach((b) => {
    const k = b.dataset.k, c = R.costOf(st, me, k), lv = k === 'ship' ? st.sloops.filter((d) => d.team === me).length : T.up[k], can = c != null && T.gold >= c;
    b.classList.toggle('max', c == null); b.classList.toggle('poor', c != null && !can); b.querySelector('b').textContent = c == null ? 'Max' : c;
    const im = b.querySelector('img'); const want = IMG.up[k][can || c == null ? 0 : 1]; if (im.getAttribute('src') !== want) im.src = want;
    b.querySelectorAll('.pips i').forEach((p, i) => p.classList.toggle('on', i < lv));
  });
  drawMini();
}
function drawMini() {
  const m = $('#mini'); if (!m) return; const g = m.getContext('2d'), w = m.width, h = m.height, P = R.PLAY;
  const map = (x, y) => { let u = (x - P.x0) / (P.x1 - P.x0), v = (y - P.y0) / (P.y1 - P.y0); if (V.flip) { u = 1 - u; v = 1 - v; } return [u * w, v * h]; };
  g.fillStyle = '#1d4f9e'; g.fillRect(0, 0, w, h);
  const col = (o) => (o < 0 ? '#c8dcf0' : o === me ? '#4aa3e6' : '#e03c32');
  st.ports.forEach((I, i) => { const [x, y] = map(R.PORTS[i].x, R.PORTS[i].y); g.fillStyle = '#55a83c'; g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fill(); g.fillStyle = col(I.owner); g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); });
  R.HOMES.forEach((H, t) => { const [x, y] = map(H.x, H.y); g.fillStyle = '#55a83c'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.fillStyle = col(t); g.fillRect(x - 3.5, y - 3.5, 7, 7); });
  if (st.chest) { const [x, y] = map(st.chest.x, st.chest.y); g.fillStyle = '#ffd23c'; g.fillRect(x - 2.5, y - 2, 5, 4); }
  st.ships.forEach((j) => { if (!j.alive) return; const [x, y] = map(j.x, j.y); g.fillStyle = j.team === me ? '#ffffff' : '#ff8a70'; g.beginPath(); g.arc(x, y, j.team === me ? 3 : 2.5, 0, 7); g.fill(); if (j.team === me) { g.strokeStyle = '#4aa3e6'; g.lineWidth = 1.5; g.stroke(); } });
}

// ---------- tap cards: picture, one plain sentence, helps (green) / hurts (red), Read button ----------
const CARDS = {
  you: () => ({ t: 'Your ship', pic: shipPic('blue', 2), say: 'Your pirate ship: drag to sail it.', good: [{ ic: IMG.cannon, p: 'Fires both sides' }, { ic: portPic(1, 0.5), p: 'Takes ports' }], bad: [{ ic: shipPic('blue', 1), p: 'Sinks at 0, back in 5s' }] }),
  hull: () => ({ t: 'Your ship', pic: shipPic('blue', 2), say: 'The blue bar is how much hull you have left.', good: [{ ic: icon('heart', 20), p: 'Heal at your home port' }, { ic: IMG.up.armor[0], p: 'Armor adds more' }], bad: [{ ic: shipPic('red', 1), p: 'Red cannonballs hurt it' }] }),
  foe: () => ({ t: 'Red ship', pic: shipPic('red', 2), say: 'Red wants your ports and your home.', good: [{ ic: IMG.gold, p: 'Sink it: +25 gold' }], bad: [{ ic: IMG.cannon, p: 'Fires at you' }] }),
  mySloop: () => ({ t: 'Your sloop', pic: sloopPic('blue', 3), say: 'A small ship that follows you and fires by itself.', good: [{ ic: IMG.cannon, p: 'Extra cannons' }], bad: [{ ic: sloopPic('blue', 1), p: 'Gone if sunk' }] }),
  foeSloop: () => ({ t: 'Red sloop', pic: sloopPic('red', 3), say: 'A small Red ship that follows Red.', good: [{ ic: sloopPic('red', 1), p: 'Sinks fast' }], bad: [{ ic: IMG.cannon, p: 'Fires at you' }] }),
  port: (o) => ({ t: o === me ? 'Your port' : o < 0 ? 'Free port' : 'Red port', pic: portPic(o < 0 ? 0 : o === me ? 1 : 2, 2), say: 'Stay in its circle for 3 seconds to take it.', good: [{ ic: IMG.gold, p: '+4 gold a second' }], bad: [{ ic: portPic(2, 0.5), p: 'Red can take it back' }] }),
  myHome: () => ({ t: 'Your home port', pic: portPic(1, 2), say: 'If Red sinks your forts and holds this circle, you lose.', good: [{ ic: icon('heart', 20), p: 'Heals your ship' }], bad: [{ ic: shipPic('red', 1), p: 'Red attacks it' }] }),
  foeHome: () => ({ t: 'Red home port', pic: portPic(2, 2), say: 'Sink both Red forts, then hold this circle for 5 seconds to win.', good: [{ ic: icon('trophy', 20), p: 'Win the game' }], bad: [{ ic: fortPic(2, 1), p: 'Guarded by 2 forts' }] }),
  myFort: () => ({ t: 'Your fort', pic: fortPic(1, 2), say: 'Your cannon on land that fires at Red boats.', good: [{ ic: portPic(1, 0.5), p: 'Guards your home' }], bad: [{ ic: icon('alert', 18), p: 'Red can sink it' }] }),
  foeFort: () => ({ t: 'Red fort', pic: fortPic(2, 2), say: 'Red cannon on land: sink it with broadsides.', good: [{ ic: icon('trophy', 20), p: 'Sink both to reach the win' }], bad: [{ ic: IMG.cannon, p: 'Fires at you' }] }),
  chest: () => ({ t: 'Treasure chest', pic: chestPic(3), say: 'Sail over it to grab the gold.', good: [{ ic: IMG.gold, p: '+40 gold' }], bad: [{ ic: shipPic('red', 1), p: 'Red wants it too' }] }),
  gold: () => ({ t: 'Gold', pic: goldPic(4), say: '2 a second, plus 4 for each port you own.', good: [{ ic: IMG.up.ship[0], p: 'Buy upgrades' }, { ic: chestPic(1), p: 'Chests give 40' }], bad: [{ ic: IMG.gold, p: 'Red earns too' }] }),
  goal: () => ({ t: 'Goal', pic: fortPic(2, 2), say: 'Sink both Red forts, then hold the Red home port circle for 5 seconds.', good: [{ ic: icon('trophy', 20), p: 'Win the game' }], bad: [{ ic: fortPic(1, 1), p: 'Red wants the same' }] }),
  fire: () => ({ t: 'Fire', pic: IMG.cannon, say: 'Tap to fire the cannons on that side of your ship.', good: [{ ic: IMG.cannon, p: 'Hits ships and forts' }, { ic: icon('scope', 18), p: 'Glows red when aimed' }], bad: [{ ic: icon('hourglass', 18), p: 'Must reload' }] }),
  map: () => ({ t: 'Map', pic: null, svg: '<canvas id="bigMini" width="132" height="192"></canvas>', say: 'All the ports: blue is yours, red is Red, white is free.', good: [{ ic: portPic(0, 0.5), p: 'Find free ports' }], bad: [] }),
  sails: () => upCard('sails', 'Bigger sails, faster ship.', [{ ic: IMG.up.sails[0], p: '+15% speed' }], []),
  cannons: () => upCard('cannons', 'One more cannon each side and harder hits.', [{ ic: IMG.cannon, p: '+1 ball, +2 damage' }], []),
  armor: () => upCard('armor', 'A thicker hull takes more hits.', [{ ic: icon('heart', 20), p: '+50 hull' }], []),
  crew: () => upCard('crew', 'More crew reload the cannons faster.', [{ ic: icon('hourglass', 18), p: '18% faster reload' }], []),
  ship: () => upCard('ship', 'A sloop that sails with you and fires by itself.', [{ ic: sloopPic('blue', 1), p: 'Up to 3' }], [{ ic: icon('alert', 18), p: 'Gone if sunk' }]),
};
function upCard(k, say, good, bad) { const lv = k === 'ship' ? st.sloops.filter((d) => d.team === me).length : st.teams[me].up[k];
  return { t: UPG_NAME[k] + (k === 'ship' ? ' (sloop)' : ' upgrade'), pic: upPic(k, false, 4), say, good, bad, lv, max: R.UPG[k].max, buy: k }; }
const chip = (c) => (c.ic && c.ic.startsWith('<') ? c.ic : `<img src="${c.ic}" alt="">`) + `<span>${esc(c.p)}</span>`;
let cardOpen = null;
function speak(text) { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; speechSynthesis.speak(u); } catch (e) { /* no voice */ } }
function closeCard() { if (cardOpen) { cardOpen.remove(); cardOpen = null; } try { speechSynthesis.cancel(); } catch (e) { /* ignore */ } uiPause = !!document.querySelector('.screen.menu'); }
function openCard(key, arg) {
  closeCard(); const c = CARDS[key](arg); sfx.unlock();
  const lvl = c.max ? `<div class="lv">Level <b>${c.lv}</b> of ${c.max}<span class="pips">${Array.from({ length: c.max }, (_, i) => `<i class="${i < c.lv ? 'on' : ''}"></i>`).join('')}</span></div>` : '';
  const sh = el(`<div class="sheet" role="dialog"><div class="sh-pic">${c.pic ? `<img src="${c.pic}" alt="">` : c.svg}</div><div class="sh-body"><h3>${esc(c.t)}</h3><p>${esc(c.say)}</p>${lvl}
    <div class="chips">${c.good.map((g) => `<span class="chipg good">${chip(g)}</span>`).join('')}${c.bad.map((g) => `<span class="chipg bad">${chip(g)}</span>`).join('')}</div></div>
    <div class="sh-acts"><button class="btn" id="cRead">${icon('sound', 22)}<em>Read</em></button>${c.buy ? '<button class="btn primary" id="cBuy"></button>' : ''}<button class="btn" id="cClose">${icon('x', 22)}<em>Close</em></button></div></div>`);
  document.body.append(sh); cardOpen = sh; if (mode === 'solo') uiPause = true;
  $('#cRead', sh).onclick = () => speak(c.t + '. ' + c.say + (c.good.length ? ' Helps you: ' + c.good.map((g) => g.p).join(', ') + '.' : '') + (c.bad.length ? ' Watch out: ' + c.bad.map((g) => g.p).join(', ') + '.' : ''));
  $('#cClose', sh).onclick = () => { sfx.click(); closeCard(); };
  if (c.buy) {
    const b = $('#cBuy', sh);
    const paint = () => { const cc = R.costOf(st, me, c.buy), g = Math.floor(st.teams[me].gold); const nc = CARDS[key](arg); const lb = sh.querySelector('.lv b'); if (lb) lb.textContent = nc.lv; sh.querySelectorAll('.lv .pips i').forEach((p, i) => p.classList.toggle('on', i < nc.lv));
      if (cc == null) { b.innerHTML = 'Maxed out'; b.disabled = true; } else if (g < cc) { b.innerHTML = `<img src="${IMG.goldS}" width="14" height="14" alt="">Need ${cc - g} more gold`; b.classList.add('poor'); } else { b.innerHTML = `<img src="${IMG.gold}" width="22" height="22" alt="">Buy · ${cc} gold`; b.classList.remove('poor'); } };
    paint(); sh.paint = paint; b.onclick = () => { doBuy(c.buy); setTimeout(paint, 30); };
  }
  if (key === 'map') { const big = $('#bigMini', sh), m = $('#mini'); const draw = () => { if (!big.isConnected) return; drawMini(); const g = big.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(m, 0, 0, big.width, big.height); setTimeout(draw, 150); }; draw(); }
}
let pendingBuys = [], pendingFires = [];
function doBuy(k) {
  sfx.unlock();
  if (mode === 'guest') { const c = R.costOf(st, me, k); if (c == null) { sfx.no(); return false; } if (st.teams[me].gold < c) { sfx.no(); toast('Need ' + (c - Math.floor(st.teams[me].gold)) + ' more gold', 'bad'); return false; }
    pendingBuys.push({ s: Date.now() + pendingBuys.length, k }); st.teams[me].gold -= c; if (k !== 'ship') st.teams[me].up[k]++; sfx.buy(); toast(UPG_NAME[k] + (k === 'ship' ? ': a sloop is coming' : ' bought'), 'good'); return true; }
  const r = R.buy(st, me, k);
  if (!r.ok) { sfx.no(); toast(r.why === 'gold' ? 'Need ' + r.need + ' more gold' : 'Already at the top level', 'bad'); return false; }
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
  if (mode !== 'solo') s.append(el('<div class="sub">The battle keeps going while this menu is open.</div>'));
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
    ${step(shipPic('blue', 2), '1. Sail', 'Drag anywhere on the sea to steer. Let go and your ship slows to half sail.')}
    ${step(IMG.cannon, '2. Fire broadsides', 'Cannons sit on the sides of your ship. Tap Fire left or Fire right. A dotted red ring shows an enemy you can hit, and the button glows.')}
    ${step(portPic(1, 1), '3. Take ports', 'Stay inside a port circle for 3 seconds. Each port you own pays 4 gold a second. Grab treasure chests for 40 gold.')}
    ${step(IMG.up.ship[0], '4. Upgrade your fleet', 'Tap the buttons at the bottom: Sails, Cannons, Armor, Crew, or an extra Ship that sails with you.')}
    ${step(fortPic(2, 1), '5. Win', 'Sink both Red forts, then hold the Red home port circle for 5 seconds. Heal at your own home port.')}
    <div class="sub">Tap anything below, or any piece on the map, to learn about it.</div><div class="hgrid"></div>
    <button class="btn primary" id="hBack">${icon('play')}Back to the game</button></div>`));
  const grid = $('.hgrid', s);
  const items = [['you', 'Your ship'], ['foe', 'Red ship'], ['mySloop', 'Sloop'], ['port', 'Port', -1], ['myHome', 'Your home'], ['foeHome', 'Red home'], ['foeFort', 'Fort'], ['chest', 'Chest'], ['gold', 'Gold'], ['hull', 'Hull'], ['fire', 'Fire'], ['goal', 'Goal'], ['map', 'Map'], ['sails', 'Sails'], ['cannons', 'Cannons'], ['armor', 'Armor'], ['crew', 'Crew'], ['ship', 'Ship']];
  for (const [k, lab, arg] of items) { const c = CARDS[k](arg); const b = el(`<button class="htile">${c.pic ? `<img src="${c.pic}" alt="">` : c.svg.replace('id="bigMini"', '')}<em>${lab}</em></button>`); b.onclick = () => openCard(k, arg); grid.append(b); }
  $('#hBack', s).onclick = () => { sfx.click(); s.remove(); closeCard(); uiPause = false; };
}
function askLevel() {
  return new Promise((res) => {
    const s = screen();
    s.append(el('<div><div class="title">Pirate Archipelago</div><div class="sub">How strong should the Red captain be?</div></div>'));
    s.append(el(`<div class="col"><button class="btn primary" id="lvE">${icon('star')}<span class="lk-t">Easy<small>Red is slow to aim and buy</small></span></button>
      <button class="btn" id="lvN">${icon('zap')}<span class="lk-t">Normal<small>Red lines up broadsides and defends</small></span></button>
      <button class="btn" id="lvB">${icon('back')}Back</button></div>`));
    $('#lvE', s).onclick = () => { sfx.click(); s.remove(); res('easy'); }; $('#lvN', s).onclick = () => { sfx.click(); s.remove(); res('normal'); }; $('#lvB', s).onclick = () => location.reload();
  });
}
function endScreen() {
  const won = st.over.winner === me; (won ? sfx.win : sfx.lose)();
  closeCard(); document.querySelectorAll('.screen.menu').forEach((s) => s.remove());
  const T = st.teams[me], mins = Math.floor(st.t / 60), secs = Math.floor(st.t % 60);
  const s = screen('end');
  s.append(el(`<div><img src="${won ? portPic(1, 2) : portPic(2, 2)}" alt="" class="endpic"><div class="title ${won ? '' : 'lose'}">${won ? 'You win!' : 'Red wins'}</div><div class="sub">${won ? 'You took the Red home port.' : 'Red took your home port.'}</div></div>`));
  s.append(el(`<div class="stats"><div><b>${mins}:${String(secs).padStart(2, '0')}</b><span>Time</span></div><div><b>${st.ports.filter((i) => i.owner === me).length}/5</b><span>Ports</span></div><div><b>${T.sinks}</b><span>Ships sunk</span></div><div><b>${Math.floor(T.earned)}</b><span>Gold earned</span></div></div>`));
  const col = el('<div class="col"></div>'); s.append(col);
  if (mode === 'solo') { const b = el(`<button class="btn primary" id="eAgain">${icon('repeat')}Play again</button>`); b.onclick = () => { s.remove(); startSolo(null, level); }; col.append(b); }
  const h = el(`<button class="btn" id="eHome">${icon('home')}Start screen</button>`); h.onclick = () => location.reload(); col.append(h);
}

// ---------- input: drag anywhere to steer, quick tap to inspect ----------
let drag = null;
const ringEl = $('#joyR'), knob = $('#joyK');
cv.addEventListener('pointerdown', (e) => { if (drag) return; sfx.unlock(); drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; try { cv.setPointerCapture(e.pointerId); } catch (x) { /* */ } });
cv.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return; let dx = e.clientX - drag.x, dy = e.clientY - drag.y; const l = Math.hypot(dx, dy);
  if (!drag.moved && l > 10) { drag.moved = true; ringEl.style.display = knob.style.display = 'block'; ringEl.style.left = drag.x + 'px'; ringEl.style.top = drag.y + 'px'; }
  if (!drag.moved) return; const M = 48; if (l > M) { dx *= M / l; dy *= M / l; } input.dx = dx / M; input.dy = dy / M; knob.style.left = (drag.x + dx) + 'px'; knob.style.top = (drag.y + dy) + 'px';
});
const dragEnd = (e) => { if (!drag || e.pointerId !== drag.id) return; const tap = !drag.moved && performance.now() - drag.t < 450; const x = drag.x, y = drag.y; drag = null; input.dx = input.dy = 0; ringEl.style.display = knob.style.display = 'none'; if (tap && e.type === 'pointerup') pick(x, y); };
cv.addEventListener('pointerup', dragEnd); cv.addEventListener('pointercancel', dragEnd);
addEventListener('keydown', (e) => { input.keys[e.code] = 1; if (!e.repeat && (e.code === 'KeyQ' || e.code === 'KeyJ')) input.fire = 'L'; if (!e.repeat && (e.code === 'KeyE' || e.code === 'KeyK')) input.fire = 'R'; });
addEventListener('keyup', (e) => { input.keys[e.code] = 0; });
function pick(cx, cy) {
  if (!st || over) return;
  const [bx, by] = cssToBuf(cx, cy), [wx, wy] = toWorld(V, bx, by); let best = null, bd = 1e9;
  const tryIt = (x, y, r, key, arg) => { const d = Math.hypot(x - wx, y - wy); if (d < r && d < bd) { bd = d; best = [key, arg]; } };
  for (const j of st.ships) if (j.alive) tryIt(j.x, j.y, 26 * BOAT_SCALE, j.team === me ? 'you' : 'foe');
  for (const d of st.sloops) tryIt(d.x, d.y, 16 * BOAT_SCALE, d.team === me ? 'mySloop' : 'foeSloop');
  for (const f of st.forts) tryIt(f.x, f.y, 20, f.team === me ? 'myFort' : 'foeFort');
  if (st.chest) tryIt(st.chest.x, st.chest.y, 20, 'chest');
  R.HOMES.forEach((H, t) => tryIt(H.x, H.y, H.land + 8, t === me ? 'myHome' : 'foeHome'));
  st.ports.forEach((I, i) => tryIt(R.PORTS[i].x, R.PORTS[i].y, R.PORTS[i].land + 8, 'port', I.owner));
  if (best) { sfx.click(); openCard(best[0], best[1]); }
}
function localInput() {
  const k = input.keys; let ix = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), iy = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
  ix += input.dx; iy += input.dy; const j = st.ships[me];
  let fire = null; if (input.fire && j.alive) fire = sideFor(input.fire, j); input.fire = null;
  if (Math.hypot(ix, iy) < 0.2) return { fire };
  return V.flip ? { ax: -ix, ay: -iy, fire } : { ax: ix, ay: iy, fire };
}

// ---------- events -> feel ----------
function shakeAdd(a) { V.shake = Math.min(8, V.shake + a); }
function pulse(id) { const h = document.getElementById(id); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); }
const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (x) { /* */ } };
function onEvents() {
  const near = (x, y, r = 240) => Math.hypot(x - V.camx, y - V.camy) < r;
  for (const e of st.ev) {
    if (e.id <= lastEv) continue; lastEv = e.id;
    if (e.k === 'fire') {
      // muzzle flash + smoke puffs along the firing side, drifting outward
      const ox = Math.sin(e.h), oy = -Math.cos(e.h), fx = -oy, fy = ox, n = e.n || 1, half = e.fort ? 0 : e.sloop ? 6 : 12;
      for (let i = 0; i < n; i++) { const t = n === 1 ? 0 : (i / (n - 1) - 0.5) * 2 * half; V.fx.push({ k: 'smoke', x: e.x + fx * t + ox * (e.fort ? 14 : 12), y: e.y + fy * t + oy * (e.fort ? 14 : 12), vx: ox * 14, vy: oy * 14, t: -i * 0.06, life: 0.4, sc: e.sloop ? 0.7 : 1 }); }
      if (near(e.x, e.y)) sfx.cannon(e.team === me, n); if (e.team === me && !e.sloop && !e.fort) shakeAdd(1.6);
    } else if (e.k === 'hit') {
      V.flashes.push({ x: e.x, y: e.y, at: V.now }); V.fx.push({ k: 'exp', x: e.x, y: e.y, t: 0, life: 0.55, big: false });
      for (let i = 0; i < 6; i++) V.fx.push({ k: 'chip', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 120, vy: (Math.random() - 0.5) * 120, t: 0, life: 0.4, c: i & 1 ? 28 : 29 });
      for (let i = 0; i < 4; i++) V.fx.push({ k: 'spark', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 140, vy: (Math.random() - 0.5) * 140, t: 0, life: 0.18 });
      if (e.tm === me && e.on === 'ship') { shakeAdd(3); pulse('hurt'); sfx.hurt(); buzz(20); }
      else if (e.team === me && e.on === 'ship') { if (mode === 'solo') hitStop = Math.max(hitStop, 0.04); sfx.crunch(); }
      else if (near(e.x, e.y)) sfx.crunch();
    } else if (e.k === 'splash') {
      if (isWater(e.x, e.y)) V.fx.push({ k: 'splash', x: e.x, y: e.y, t: 0, life: 0.4 }); else for (let i = 0; i < 4; i++) V.fx.push({ k: 'puff', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, t: 0, life: 0.5 });
      if (near(e.x, e.y, 160) && Math.random() < 0.4) sfx.splash();
    } else if (e.k === 'sink') {
      const big = e.on === 'ship';
      V.fx.push({ k: 'exp', x: e.x, y: e.y, t: 0, life: 0.6, big });
      for (let i = 0; i < (big ? 4 : 2); i++) V.fx.push({ k: 'splash', x: e.x + (Math.random() - 0.5) * 30, y: e.y + (Math.random() - 0.5) * 30, t: -0.15 - i * 0.12, life: 0.4, sc: 1.4 });
      for (let i = 0; i < 10; i++) V.fx.push({ k: 'chip', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 200, vy: (Math.random() - 0.5) * 200, t: 0, life: 0.6, c: i & 1 ? 28 : 29 });
      V.fx.push({ k: 'ring', x: e.x, y: e.y, t: 0, life: 0.5, c: 12, R: 80 });
      if (near(e.x, e.y, 320)) { shakeAdd(big ? 6 : 3); sfx.sink(); }
      if (big && e.team !== me) { if (mode === 'solo') hitStop = 0.09; pulse('flash'); toast('Red ship sunk! +25 gold', 'good'); }
      if (big && e.team === me) { toast('Your ship sank. Back in 5 seconds.', 'bad'); buzz(60); }
      if (!big && e.team === me) toast('You lost a sloop', 'bad');
    } else if (e.k === 'boom') {
      for (let i = 0; i < 5; i++) V.fx.push({ k: 'exp', x: e.x + (Math.random() - 0.5) * 26, y: e.y + (Math.random() - 0.5) * 26, t: -i * 0.1, life: 0.6, big: i === 0 });
      for (let i = 0; i < 10; i++) V.fx.push({ k: 'puff', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 40, vy: (Math.random() - 0.5) * 40, t: 0, life: 1.1 });
      if (near(e.x, e.y, 320)) { shakeAdd(6); sfx.boom(true); }
      if (e.team !== me) { if (mode === 'solo') hitStop = 0.08; const left = R.fortsLeft(st, 1 - me); toast(left ? 'Red fort sunk! ' + left + ' to go' : 'Both Red forts sunk! Take the Red home port', 'good'); }
      else toast('Red sank one of your forts', 'bad');
    } else if (e.k === 'cap') {
      V.fx.push({ k: 'ring', x: e.x, y: e.y, t: 0, life: 0.6, c: e.team === me ? 10 : 26, R: e.home ? 160 : 100 }); sfx.capture(e.team === me);
      if (!e.home) toast(e.team === me ? 'You took a port! +4 gold a second' : e.was === me ? 'Red took your port!' : 'Red took a port', e.team === me ? 'good' : 'bad');
    } else if (e.k === 'chest') { sfx.chime(); } // no toast: the chest icon + edge arrow points to it while it is off screen
    else if (e.k === 'loot') { for (let i = 0; i < 5; i++) V.fx.push({ k: 'coin', x: e.x + (i - 2) * 6, y: e.y, t: -i * 0.05, life: 0.7 }); sfx.coin(); toast(e.team === me ? 'Treasure! +40 gold' : 'Red grabbed the chest', e.team === me ? 'good' : 'bad'); }
    else if (e.k === 'pay') { st.ports.forEach((I, i) => { if (I.owner === me && near(R.PORTS[i].x, R.PORTS[i].y, 260)) V.fx.push({ k: 'coin', x: R.PORTS[i].x + 10, y: R.PORTS[i].y - 14, t: 0, life: 0.6 }); }); }
    else if (e.k === 'buy') { if (e.team === me && mode !== 'guest') { sfx.buy(); toast(e.u === 'ship' ? 'A sloop joined your fleet' : UPG_NAME[e.u] + ' level ' + st.teams[me].up[e.u], 'good'); } }
    else if (e.k === 'win') { if (!over) { over = true; saveNow(); setTimeout(endScreen, 1700); } }
  }
}
function stepFx(dt) {
  V.shake = Math.max(0, V.shake - dt * 18);
  for (const f of V.fx) { f.t += dt; if (f.t > 0 && f.vx !== undefined) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.92; f.vy *= 0.92; } }
  V.fx = V.fx.filter((f) => f.t < f.life); if (V.fx.length > 500) V.fx.splice(0, V.fx.length - 500);
  V.flashes = V.flashes.filter((f) => V.now - f.at < 200);
  // wake: stamp one V behind each boat every few pixels of travel
  const boats = [...st.ships.filter((j) => j.alive).map((j) => ['s' + j.team + ':' + j.life, j, 26 * BOAT_SCALE]), ...st.sloops.map((d) => ['d' + d.id, d, 16 * BOAT_SCALE])];
  for (const [id, b, back] of boats) { const L = wakeLast.get(id); if (!L || Math.hypot(b.x - L[0], b.y - L[1]) > 9) { wakeLast.set(id, [b.x, b.y]); if (L) V.fx.push({ k: 'wake', x: b.x - Math.sin(b.h) * back, y: b.y + Math.cos(b.h) * back, h: b.h, t: 0, life: 1.0 }); } }
  for (const j of st.ships) if (j.alive && j.hp < R.stats(st, j.team).maxHp * 0.35 && Math.random() < 0.3) V.fx.push({ k: 'puff', x: j.x + (Math.random() - 0.5) * 8, y: j.y + (Math.random() - 0.5) * 8, vx: 4, vy: -10, t: 0, life: 0.9 });
  // the one map hint: ring the enemy your ready broadside can hit
  V.target = null; const j = st.ships[me];
  if (j.alive) for (const side of ['L', 'R']) { if ((side === 'L' ? j.cdL : j.cdR) > 0) continue; const tg = R.broadsideTarget(st, me, j.x, j.y, j.h, side); if (tg) { V.target = { x: tg.ref.x, y: tg.ref.y, r: tg.r }; break; } }
}

// Chest off screen: a chest icon with an arrow sits at the screen edge, pointing toward it (no wording on the map).
function updateChestMark() {
  const m = $('#chestMark'); if (!m) return;
  const c = st.chest; if (!c || st.over) { m.hidden = true; return; }
  const s = V.flip ? -1 : 1, bx = G.W / 2 + s * (c.x - V.camx), by = G.H / 2 + s * (c.y - V.camy), r = cv.getBoundingClientRect();
  const cx = bx / G.W * r.width, cy = by / G.H * r.height, W = innerWidth, H = innerHeight;
  const shop = $('#shop'), top = ($('#goal')?.getBoundingClientRect().bottom || 110) + 34, bot = (shop ? shop.getBoundingClientRect().top : H) - 12;
  if (cx > 20 && cx < W - 20 && cy > top - 24 && cy < bot) { m.hidden = true; return; }
  m.hidden = false;
  let x = Math.max(36, Math.min(W - 36, cx)), y = Math.max(top, Math.min(bot - 30, cy));
  // keep clear of the side buttons (Menu / Help / Map) on the right
  const side = $('#side')?.getBoundingClientRect();
  if (side && x > side.left - 34 && y > side.top - 40 && y < side.bottom + 40) x = side.left - 36;
  m.style.left = x + 'px'; m.style.top = y + 'px';
  const ang = Math.atan2(cy - y, cx - x) * 180 / Math.PI + 90; m.querySelector('.ca').style.transform = 'rotate(' + ang + 'deg)';
}
// ---------- online: host runs the match, guest sails its own ship and sends it ----------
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
  const mine = st && st.ships[me], sj = s.ships[me];
  if (mine && mine.alive && sj.alive && sj.life === mine.life) for (const f of ['x', 'y', 'h', 'turn', 'speed']) sj[f] = mine[f];
  pendingBuys = pendingBuys.filter((b) => b.s > (s.teams[me].buyAck || 0)); pendingFires = pendingFires.filter((b) => b.s > (s.teams[me].fireAck || 0));
  for (const b of pendingBuys) { const c = R.costOf(s, me, b.k); if (c != null) { s.teams[me].gold -= c; if (b.k !== 'ship') s.teams[me].up[b.k]++; } }
  if (!net.gotSnap) { lastEv = s.evSeq; net.gotSnap = true; }
  st = s; net.snapAt = Date.now();
}
function hostRemoteInput() {
  const g = net.guestIn; if (!g || !g.at) return {};
  const j = st.ships[1], T = st.teams[1];
  if (g.buys) for (const b of Object.values(g.buys)) if (b && b.s > (T.buyAck || 0)) { R.buy(st, 1, b.k); T.buyAck = b.s; }
  let fire = null; if (g.fires) for (const f of Object.values(g.fires)) if (f && f.s > (T.fireAck || 0)) { fire = f.side; T.fireAck = f.s; }
  if (g.life !== j.life || !j.alive) return {};
  const age = Math.min(0.3, (Date.now() - net.recvAt) / 1000);
  return { remote: { x: g.x + Math.sin(g.h) * g.speed * age, y: g.y - Math.cos(g.h) * g.speed * age, h: g.h, turn: g.turn, speed: g.speed }, fire };
}
function guestStep(dt) {
  st.t += dt;
  const j = st.ships[me], inp = localInput();
  if (j.alive) { R.sailShip(j, inp, R.stats(st, me), dt); if (inp.fire) { const key = inp.fire === 'L' ? 'cdL' : 'cdR'; if (j[key] <= 0) { pendingFires.push({ s: Date.now(), side: inp.fire }); j[key] = R.stats(st, me).reload; } } j.cdL = Math.max(0, j.cdL - dt); j.cdR = Math.max(0, j.cdR - dt); }
  const o = st.ships[1 - me]; if (o.alive) { o.h += (o.turn || 0) * 1.25 * dt; o.x += Math.sin(o.h) * o.speed * dt; o.y -= Math.cos(o.h) * o.speed * dt; }
  for (const d of st.sloops) { d.h += (d.turn || 0) * 2 * dt; d.x += Math.sin(d.h) * d.speed * dt; d.y -= Math.cos(d.h) * d.speed * dt; }
  for (const b of st.balls) { if (b.delay > 0) { b.delay -= dt; continue; } b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; } st.balls = st.balls.filter((b) => b.life > 0);
  for (const w of st.wrecks) w.t += dt;
}
function netTick(dt) {
  const now = Date.now();
  if (mode === 'host') {
    netPause = !st.over && (!net.guestIn || now - net.recvAt > 6000);
    if ((net.sendT -= dt) <= 0) { net.sendT = 0.12; net.sendSnap({ j: snapJSON(), at: now }); }
  } else {
    netPause = !st.over && (!net.gotSnap || now - net.snapAt > 6000);
    if ((net.sendT -= dt) <= 0) { net.sendT = 0.1; const j = st.ships[me]; net.sendIn({ x: +j.x.toFixed(1), y: +j.y.toFixed(1), h: +j.h.toFixed(3), turn: +j.turn.toFixed(2), speed: +j.speed.toFixed(1), life: j.life, buys: pendingBuys.slice(-6), fires: pendingFires.slice(-4), at: now }); }
  }
  if ((net.touchT -= dt) <= 0) { net.touchT = 30; lobby.touch(roomInfo.id, roomInfo.name, me === 0 ? 'p1' : 'p2'); }
  const bn = $('#banner'); bn.textContent = netPause ? (mode === 'host' ? 'Waiting for the other captain…' : 'Waiting for the host…') : ''; bn.classList.toggle('show', netPause);
}
let saveT = 3;
function label() { return 'Min ' + Math.floor(st.t / 60) + (mode === 'solo' ? ' · ' + (level === 'easy' ? 'Easy' : 'Normal') : ''); }
function saveNow() {
  if (!st) return;
  if (mode === 'solo') { if (st.over) lobby.clearSolo(); else lobby.saveSolo(JSON.parse(snapJSON()), { label: label() }); }
  else if (mode === 'host' && net) { net.save({ j: snapJSON(), label: label(), over: !!st.over, at: Date.now() }); if (st.over) lobby.endGame(); }
}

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
      } else input.fire = null;
    }
    onEvents(); stepFx(dt);
    const j = st.ships[me], home = R.HOMES[me];
    const tx = j.alive ? j.x + Math.sin(j.h) * 30 : home.x, ty = j.alive ? j.y - Math.cos(j.h) * 30 : home.y, k = Math.min(1, dt * 4);
    V.camx += (tx - V.camx) * k; V.camy += (ty - V.camy) * k;
    renderTop(st, V); present();
    if ((hudT -= dt) <= 0) { hudT = 0.1; updateHud(); updateChestMark(); if (cardOpen && cardOpen.paint) cardOpen.paint(); }
  }
  if (!st) { if (!backdrop) backdrop = makeBackdrop(); backdrop.now = now; renderAttract(backdrop); present(); }
  requestAnimationFrame(frame);
}
let backdrop = null;
function makeBackdrop() {
  const b = R.newGame({ mode: 'solo' });
  b.ports[2].owner = 0; b.ports[3].owner = 1; b.ports[4].cap = 0; b.ports[4].p = 0.6;
  b.ships[0].x = 470; b.ships[0].y = 430; b.ships[0].h = 0.5; b.ships[1].x = 600; b.ships[1].y = 400; b.ships[1].h = 3.6; b.chest = { x: 400, y: 512 };
  return { st: b, me: 0, flip: false, camx: 512, camy: 470, shake: 0, now: 0, fx: [], flashes: [], sx: 0, sy: 0, target: null };
}

// ---------- start ----------
let lobby;
function beginMatch() {
  V.me = me; V.flip = me === 1; const j = st.ships[me]; V.camx = j.x; V.camy = j.y; lastEv = st.evSeq; over = !!st.over;
  $('#ui').hidden = false; updateHud();
  document.body.classList.add('inmatch');
  if (st.over) setTimeout(endScreen, 300);
}
function startSolo(resume, lv) {
  mode = 'solo'; me = 0; aiMem = newAiMem(); level = lv || (resume && resume.level) || 'normal';
  st = resume || R.newGame({ level, mode: 'solo', seed: (Math.random() * 1e9) | 0 }); st.level = level; over = false; uiPause = false;
  document.querySelectorAll('.screen').forEach((s) => s.remove()); beginMatch(); saveNow();
  if (!resume) toast('Drag to sail. Stay in a port circle to take it!');
}
async function startOnline(res) {
  roomInfo = { id: res.id || res.room.code, name: res.name }; me = res.me === 'p1' ? 0 : 1; mode = me === 0 ? 'host' : 'guest';
  let saved = null; try { saved = await res.room.get('st'); } catch (e) { /* offline */ }
  if (saved && saved.j) { try { st = JSON.parse(saved.j); } catch (e) { st = null; } }
  if (!st) st = R.newGame({ mode: 'online', seed: (Math.random() * 1e9) | 0 });
  startNet(); beginMatch(); if (mode === 'host') saveNow();
  toast('You are Blue. Drag to sail!');
}
(async () => {
  await loadArt(); await new Promise((r) => setTimeout(r, 20)); buildWorld(); buildHud();
  $('#boot').remove(); requestAnimationFrame(frame);
  // start screen: the Broadsides rule shows the cannon sprite instead of the kit's line icon
  new MutationObserver(() => { const rules = document.querySelectorAll('.screen .rule'); const r2 = rules[1]; if (r2 && /Broadsides/.test(r2.textContent) && !r2.querySelector('img')) { const svg = r2.querySelector('svg'); if (svg) { const im = new Image(); im.src = upPic('cannons', false, 2); im.width = 30; im.height = 30; im.alt = ''; svg.replaceWith(im); } } }).observe(document.body, { childList: true, subtree: true });
  lobby = createLobby({ db: DB_ROOT, gameKey: 'pirateArchipelago', title: 'Pirate Archipelago', tagline: '',
    rules: [{ icon: 'compass', label: 'Sail' }, { icon: 'cannon', label: 'Broadsides' }, { icon: 'star', label: 'Take ports' }, { icon: 'trophy', label: 'Take Red home' }],
    icon, audio: sfx, toast: (m) => toast(m, 'bad'), minPlayers: 2, maxPlayers: 2, onBack: () => { location.href = '../'; } });
  const res = await lobby.start();
  if (res.bot) { if (res.resume) startSolo(res.resume); else { const lv = await askLevel(); startSolo(null, lv); } }
  else await startOnline(res);
})();
window.__where = (x, y) => { const s = V.flip ? -1 : 1, bx = G.W / 2 + s * (x - V.camx), by = G.H / 2 + s * (y - V.camy), r = cv.getBoundingClientRect(); return [bx / G.W * r.width, by / G.H * r.height]; };
window.__pa = { st: () => st, me: () => me, mode: () => mode, R, buy: (k) => doBuy(k), set: (fn) => fn(st, R), paused: () => uiPause || netPause, openCard, V };
