// Sky Islands: phone-first 1v1 jet strategy. Blue (you) vs Red. Take gold islands, buy upgrades and wingmen, wreck the Red tower.
import { createLobby } from '../lobby-kit/lobby.js';
import { icon } from '../shared/icons.js';
import { DB_ROOT, stream, writer } from '../shared/net.js';
import * as R from './rules.js';
import { aiInput, newAiMem } from './ai.js';
import { G, initScreen, resize, present, buildWorld, loadArt, S, spriteURL, renderTop, renderAttract, renderChase, renderCockpit, toWorld, cssToBuf } from './gfx.js';
import { createSfx } from './sfx.js';

const sfx = createSfx();
const $ = (s, r = document) => r.querySelector(s);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GAMES = DB_ROOT + 'games/';
const FLAME = '<svg viewBox="0 0 24 24" width="34" height="34" fill="#ffd23c" stroke="#f07a1e" stroke-width="1.6" stroke-linejoin="round"><path d="M12 2c1 4 6 6.5 6 12a6 6 0 0 1-12 0c0-3 1.6-4.6 3-6 .3 2 1.2 3 2.2 3.4C11 8.5 10.8 5 12 2z"/></svg>';
const UPG_NAME = { speed: 'Speed', guns: 'Guns', armor: 'Armor', missiles: 'Missiles', wingman: 'Wingman' };
const UPG_IC = { speed: 0, guns: 1, armor: 2, missiles: 3, wingman: 4 };

// ---------- page ----------
document.body.innerHTML = '<canvas id="c"></canvas><div id="joyR"></div><div id="joyK"></div><div id="hurt"></div><div id="flash"></div><div id="ui" hidden></div><div id="toast"></div><div id="boot" class="screen"><div class="title">Sky Islands</div><div class="dots"><span></span><span></span><span></span></div><div class="sub" id="bootMsg">Building the islands…</div></div>';
const cv = $('#c'); initScreen(cv);
addEventListener('resize', () => resize());
let toastT = 0;
function toast(msg, kind = '') { const t = $('#toast'); t.className = 'show ' + kind; t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 2200); }

// ---------- game state ----------
let st = null, me = 0, mode = 'solo', level = 'normal', aiMem = newAiMem(), view = 0, hitStop = 0, lastEv = 0, over = false, roomInfo = null;
let uiPause = false, netPause = false;
const V = { me: 0, flip: false, camx: 512, camy: 800, shake: 0, now: 0, fx: [], flashes: [], trails: [], sx: 0, sy: 0, bottomPad: 0 };
const trailOf = [{ pts: [], tt: 0, life: 0 }, { pts: [], tt: 0, life: 0 }];
const input = { dx: 0, dy: 0, on: false, boost: false, keys: {} };
let IMG = {};

// ---------- HUD ----------
function buildHud() {
  const ic = (sp) => spriteURL(sp, 2); // art note: HUD icons drawn at 2x
  IMG = { badgeB: ic(S.badges[1]), badgeR: ic(S.badges[2]), coin: spriteURL(S.coin[0], 2), coinS: spriteURL(S.coin[0], 1),
    up: Object.fromEntries(Object.keys(UPG_IC).map((k) => [k, [ic(S.icons[UPG_IC[k]]), ic(S.icons[6 + UPG_IC[k]])]])) };
  const ui = $('#ui'); ui.innerHTML = '';
  ui.append(el(`<div id="top">
    <button class="tb" id="tYou" aria-label="Your tower"><img src="${IMG.badgeB}" width="48" height="48" alt=""><span class="tc"><span class="tl">Your tower</span><span class="hbar"><i class="me" id="barMe"></i></span></span></button>
    <button class="tb gold" id="tGold" aria-label="Gold"><img src="${IMG.coin}" width="28" height="28" alt=""><span class="tc"><b id="gold">0</b><span class="tl">Gold <em id="inc"></em></span></span></button>
    <button class="tb foe" id="tFoe" aria-label="Red tower"><span class="tc"><span class="tl">Red tower</span><span class="hbar"><i class="foe" id="barFoe"></i></span></span><img src="${IMG.badgeR}" width="48" height="48" alt=""></button>
  </div>`));
  ui.append(el(`<button id="hp" aria-label="Health"><span class="tl">Health</span><span class="hbar"><i class="ok" id="barHp"></i></span></button>`));
  ui.append(el(`<div id="side">
    <button class="sb" id="bMenu">${icon('menu', 24)}<em>Menu</em></button>
    <button class="sb" id="bHelp">${icon('help', 24)}<em>Help</em></button>
    <button class="sb" id="bView">${icon('eye', 24)}<em id="viewName">View</em></button>
    <button class="sb map" id="bMap"><canvas id="mini" width="66" height="96"></canvas><em>Map</em></button>
  </div>`));
  ui.append(el(`<button id="bBoost" aria-label="Boost">${FLAME}<em>Boost</em></button>`));
  const shop = el('<div id="shop"></div>');
  for (const k of R.UPG_KEYS) shop.append(el(`<button class="ub" data-k="${k}"><img src="${IMG.up[k][0]}" width="48" height="48" alt=""><em>${UPG_NAME[k]}</em><span class="cost"><img src="${IMG.coinS}" width="14" height="14" alt=""><b>0</b></span><span class="pips"><i></i><i></i><i></i></span></button>`));
  ui.append(shop);
  ui.append(el('<div id="banner"></div>'));
  $('#tYou').onclick = () => openCard('myTower'); $('#tFoe').onclick = () => openCard('foeTower'); $('#tGold').onclick = () => openCard('gold'); $('#hp').onclick = () => openCard('health');
  $('#bMap').onclick = () => openCard('map'); $('#bMenu').onclick = openMenu; $('#bHelp').onclick = openHelp;
  $('#bView').onclick = () => { sfx.click(); view = (view + 1) % 3; $('#viewName').textContent = ['View', 'Chase', 'Cockpit'][view]; document.body.classList.toggle('v3d', view > 0); toast(['Map view', 'Chase view: steer left and right', 'Cockpit view: steer left and right'][view]); };
  shop.querySelectorAll('.ub').forEach((b) => { b.onclick = () => { sfx.click(); openCard(b.dataset.k); }; });
  const bb = $('#bBoost');
  bb.addEventListener('pointerdown', (e) => { e.preventDefault(); sfx.unlock(); input.boost = true; bb.classList.add('on'); bb.setPointerCapture(e.pointerId); });
  const off = () => { input.boost = false; bb.classList.remove('on'); }; bb.addEventListener('pointerup', off); bb.addEventListener('pointercancel', off);
}
let hudT = 0;
function updateHud() {
  const T = st.teams[me], j = st.jets[me], Sx = R.stats(st, me);
  $('#gold').textContent = Math.floor(T.gold); $('#inc').textContent = '+' + R.income(st, me) + '/s';
  $('#barMe').style.width = (st.towers[me].hp / R.TOWER_HP * 100) + '%'; $('#barFoe').style.width = (st.towers[1 - me].hp / R.TOWER_HP * 100) + '%';
  $('#barHp').style.width = (j.alive ? j.hp / Sx.maxHp * 100 : 0) + '%'; $('#hp').classList.toggle('low', j.alive && j.hp < Sx.maxHp * 0.35);
  document.querySelectorAll('.ub').forEach((b) => {
    const k = b.dataset.k, c = R.costOf(st, me, k), lv = k === 'wingman' ? st.drones.filter((d) => d.team === me).length : T.up[k], can = c != null && T.gold >= c;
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
  st.islands.forEach((I, i) => { const [x, y] = map(R.MINES[i].x, R.MINES[i].y); g.fillStyle = '#55a83c'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); g.fillStyle = col(I.owner); g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill(); });
  st.towers.forEach((t) => { const [x, y] = map(t.x, t.y); g.fillStyle = '#55a83c'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); g.fillStyle = t.hp > 0 ? col(t.team) : '#2a2c36'; g.fillRect(x - 3.5, y - 3.5, 7, 7); });
  st.jets.forEach((j) => { if (!j.alive) return; const [x, y] = map(j.x, j.y); g.fillStyle = j.team === me ? '#ffffff' : '#ff8a70'; g.beginPath(); g.arc(x, y, j.team === me ? 3 : 2.5, 0, 7); g.fill(); if (j.team === me) { g.strokeStyle = '#4aa3e6'; g.lineWidth = 1.5; g.stroke(); } });
}

// ---------- tap cards ----------
const picJet = (t) => spriteURL(S.jet[t][4 * 32], 4);
const coinPic = () => spriteURL(S.coin[0], 2);
const upPic = (k) => spriteURL(S.icons[UPG_IC[k]], 2);
// Tap cards (Art Director: too wordy): one short line + short icon-led "helps" / "hurts" phrases. Picture, label and Read button stay.
const CARDS = {
  you: () => ({ t: 'Your jet', pic: picJet('b'), say: 'Drag to steer; guns fire ahead.', good: [{ ic: spriteURL(S.mine[1], 1), p: 'Takes islands' }], bad: [{ ic: picJet('b'), p: 'Down for 4s' }] }),
  foe: () => ({ t: 'Red jet', pic: picJet('r'), say: 'Red wants your islands and tower.', good: [{ ic: coinPic(), p: 'Shoot it: +25 gold' }], bad: [{ ic: picJet('r'), p: 'Shoots you' }] }),
  myDrone: () => ({ t: 'Your wingman', pic: spriteURL(S.drone.b[0], 5), say: 'Robot plane that follows and shoots.', good: [{ ic: upPic('guns'), p: 'Extra guns' }], bad: [{ ic: spriteURL(S.drone.b[0], 2), p: 'Gone if shot' }] }),
  foeDrone: () => ({ t: 'Red wingman', pic: spriteURL(S.drone.r[0], 5), say: 'Red robot plane that follows Red.', good: [{ ic: spriteURL(S.drone.r[0], 2), p: 'Breaks easily' }], bad: [{ ic: upPic('guns'), p: 'Shoots you' }] }),
  mine: (o) => ({ t: o === me ? 'Your gold island' : o < 0 ? 'Free gold island' : 'Red gold island', pic: spriteURL(S.mine[o < 0 ? 0 : o === me ? 1 : 2], 3), say: 'Circle it for 3 seconds to take it.', good: [{ ic: coinPic(), p: '+4 gold a second' }], bad: [{ ic: spriteURL(S.mine[2], 1), p: 'Red can retake it' }] }),
  myTower: () => ({ t: 'Your tower', pic: spriteURL(S.tower[3], 2), say: 'Your home: if it falls, you lose.', good: [{ ic: icon('heart', 20), p: 'Heal at home' }], bad: [{ ic: spriteURL(S.tower[6], 1), p: 'Red attacks it' }] }),
  foeTower: () => ({ t: 'Red tower', pic: spriteURL(S.tower[6], 2), say: 'Wreck it to win.', good: [{ ic: icon('trophy', 20), p: 'Win the match' }], bad: [{ ic: spriteURL(S.turret[32 + 8], 1), p: 'Guarded by turrets' }] }),
  myTurret: () => ({ t: 'Your turret', pic: spriteURL(S.turret[16], 3), say: 'Shoots Red planes near home.', good: [{ ic: spriteURL(S.tower[3], 1), p: 'Guards your tower' }], bad: [{ ic: icon('alert', 18), p: 'Can be wrecked' }] }),
  foeTurret: () => ({ t: 'Red turret', pic: spriteURL(S.turret[32 + 8], 3), say: 'Red gun on the Red home.', good: [{ ic: spriteURL(S.tower[6], 1), p: 'Clear the way' }], bad: [{ ic: upPic('guns'), p: 'Shoots you' }] }),
  gold: () => ({ t: 'Gold', pic: spriteURL(S.coin[0], 5), say: '2 a second, +4 per island.', good: [{ ic: upPic('wingman'), p: 'Buy upgrades' }], bad: [{ ic: coinPic(), p: 'Red earns too' }] }),
  health: () => ({ t: 'Health', pic: picJet('b'), say: 'How much damage you can take.', good: [{ ic: icon('heart', 20), p: 'Heal at home' }], bad: [{ ic: picJet('b'), p: 'Zero: down 4s' }] }),
  boost: () => ({ t: 'Boost', pic: null, svg: FLAME, say: 'Hold to fly faster.', good: [{ ic: upPic('speed'), p: 'Fast travel' }], bad: [{ ic: icon('rotate', 18), p: 'Wider turns' }] }),
  view: () => ({ t: 'View', pic: null, svg: icon('eye', 64), say: 'Map, chase or cockpit view.', good: [{ ic: icon('eye', 18), p: 'Map is best' }], bad: [{ ic: icon('rotate', 18), p: 'Side views: no tap' }] }),
  map: () => ({ t: 'Map', pic: null, svg: '<canvas id="bigMini" width="132" height="192"></canvas>', say: 'All islands: blue yours, red Red.', good: [{ ic: spriteURL(S.mine[0], 1), p: 'Find free islands' }], bad: [] }),
  speed: () => upCard('speed', 'Fly faster.', [{ ic: upPic('speed'), p: '+14% speed' }], [{ ic: icon('rotate', 18), p: 'Wider turns' }]),
  guns: () => upCard('guns', 'Harder, faster guns.', [{ ic: upPic('guns'), p: '+2 damage' }], []),
  armor: () => upCard('armor', 'Take more hits.', [{ ic: icon('heart', 20), p: '+40 health' }], []),
  missiles: () => upCard('missiles', 'Auto homing missiles.', [{ ic: spriteURL(S.missile[0], 2), p: '30 damage each' }], []),
  wingman: () => upCard('wingman', 'A robot plane that follows you.', [{ ic: spriteURL(S.drone.b[0], 2), p: 'Up to 3' }], [{ ic: icon('alert', 18), p: 'Gone if shot' }]),
};
function upCard(k, say, good, bad) { const lv = k === 'wingman' ? st.drones.filter((d) => d.team === me).length : st.teams[me].up[k];
  return { t: UPG_NAME[k] + (k === 'wingman' ? '' : ' upgrade'), pic: spriteURL(S.icons[UPG_IC[k]], 4), say, good, bad, lv, max: R.UPG[k].max, buy: k }; }
const chip = (c) => `${c.ic && c.ic.startsWith('<') ? c.ic : `<img src="${c.ic}" alt="">`}<span>${esc(c.p)}</span>`;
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
      if (cc == null) { b.innerHTML = 'Maxed out'; b.disabled = true; } else if (g < cc) { b.innerHTML = `<img src="${IMG.coinS}" width="14" height="14" alt="">Need ${cc - g} more gold`; b.classList.add('poor'); } else { b.innerHTML = `<img src="${IMG.coin}" width="22" height="22" alt="">Buy · ${cc} gold`; b.classList.remove('poor'); } };
    paint(); sh.paint = paint; b.onclick = () => { doBuy(c.buy); setTimeout(paint, 30); };
  }
  if (key === 'map') { const big = $('#bigMini', sh), m = $('#mini'); const draw = () => { if (!big.isConnected) return; drawMini(); const g = big.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(m, 0, 0, big.width, big.height); setTimeout(draw, 150); }; draw(); }
}
let pendingBuys = [];
function doBuy(k) {
  sfx.unlock();
  if (mode === 'guest') { const c = R.costOf(st, me, k); if (c == null) { sfx.no(); return false; } if (st.teams[me].gold < c) { sfx.no(); toast('Need ' + (c - Math.floor(st.teams[me].gold)) + ' more gold', 'bad'); return false; }
    pendingBuys.push({ s: Date.now() + pendingBuys.length, k }); st.teams[me].gold -= c; if (k !== 'wingman') st.teams[me].up[k]++; sfx.buy(); toast(UPG_NAME[k] + (k === 'wingman' ? ' is coming' : ' bought'), 'good'); return true; }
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
    ${step(picJet('b'), '1. Steer', 'Drag anywhere on the map. Your guns fire by themselves at enemies in front of you.')}
    ${step(spriteURL(S.mine[1], 2), '2. Take islands', 'Fly circles around a gold island for 3 seconds. Each island you own pays gold every second.')}
    ${step(spriteURL(S.icons[1], 3), '3. Spend gold', 'Tap the buttons at the bottom to buy Speed, Guns, Armor, Missiles or a Wingman.')}
    ${step(spriteURL(S.tower[6], 1), '4. Win', 'Wreck the Red tower. Knock out its two turrets first. Heal over your home island.')}
    <div class="sub">Tap anything below, or any piece on the map, to learn about it.</div><div class="hgrid"></div>
    <button class="btn primary" id="hBack">${icon('play')}Back to the game</button></div>`));
  const grid = $('.hgrid', s);
  const items = [['you', 'Your jet'], ['foe', 'Red jet'], ['myDrone', 'Wingman'], ['mine', 'Gold island', -1], ['myTower', 'Your tower'], ['foeTower', 'Red tower'], ['myTurret', 'Turret'], ['gold', 'Gold'], ['health', 'Health'], ['boost', 'Boost'], ['view', 'View'], ['map', 'Map'], ['speed', 'Speed'], ['guns', 'Guns'], ['armor', 'Armor'], ['missiles', 'Missiles'], ['wingman', 'Wingman']];
  for (const [k, lab, arg] of items) { const c = CARDS[k](arg); const b = el(`<button class="htile">${c.pic ? `<img src="${c.pic}" alt="">` : c.svg.replace('id="bigMini"', '')}<em>${lab}</em></button>`); b.onclick = () => openCard(k, arg); grid.append(b); }
  $('#hBack', s).onclick = () => { sfx.click(); s.remove(); closeCard(); uiPause = false; };
}
function askLevel() {
  return new Promise((res) => {
    const s = screen();
    s.append(el('<div><div class="title">Sky Islands</div><div class="sub">How strong should Red be?</div></div>'));
    s.append(el(`<div class="col"><button class="btn primary" id="lvE">${icon('star')}<span class="lk-t">Easy<small>Red flies slow and wide</small></span></button>
      <button class="btn" id="lvN">${icon('zap')}<span class="lk-t">Normal<small>Red boosts, defends and buys fast</small></span></button>
      <button class="btn" id="lvB">${icon('back')}Back</button></div>`));
    $('#lvE', s).onclick = () => { sfx.click(); s.remove(); res('easy'); }; $('#lvN', s).onclick = () => { sfx.click(); s.remove(); res('normal'); }; $('#lvB', s).onclick = () => location.reload();
  });
}
function endScreen() {
  const won = st.over.winner === me; (won ? sfx.win : sfx.lose)();
  closeCard(); document.querySelectorAll('.screen.menu').forEach((s) => s.remove());
  const T = st.teams[me], mins = Math.floor(st.t / 60), secs = Math.floor(st.t % 60);
  const s = screen('end');
  s.append(el(`<div><img src="${spriteURL(S.tower[(won ? 2 : 1) * 3 + 2], 2)}" alt="" class="endpic"><div class="title ${won ? '' : 'lose'}">${won ? 'You win!' : 'Red wins'}</div><div class="sub">${won ? 'You wrecked the Red tower.' : 'Red wrecked your tower.'}</div></div>`));
  s.append(el(`<div class="stats"><div><b>${mins}:${String(secs).padStart(2, '0')}</b><span>Time</span></div><div><b>${st.islands.filter((i) => i.owner === me).length}/5</b><span>Islands</span></div><div><b>${T.kills}</b><span>Shot down</span></div><div><b>${Math.floor(T.earned)}</b><span>Gold earned</span></div></div>`));
  const col = el('<div class="col"></div>'); s.append(col);
  if (mode === 'solo') { const b = el(`<button class="btn primary" id="eAgain">${icon('repeat')}Play again</button>`); b.onclick = () => { s.remove(); startSolo(null, level); }; col.append(b); }
  const h = el(`<button class="btn" id="eHome">${icon('home')}Start screen</button>`); h.onclick = () => location.reload(); col.append(h);
}

// ---------- input: drag anywhere to steer, quick tap to inspect ----------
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
addEventListener('keydown', (e) => { input.keys[e.code] = 1; if (e.code === 'KeyV' && !e.repeat && st) document.getElementById('bView')?.click(); });
addEventListener('keyup', (e) => { input.keys[e.code] = 0; });
function pick(cx, cy) {
  if (!st || view !== 0 || over) return;
  const [bx, by] = cssToBuf(cx, cy), [wx, wy] = toWorld(V, bx, by); let best = null, bd = 1e9;
  const tryIt = (x, y, r, key, arg) => { const d = Math.hypot(x - wx, y - wy); if (d < r && d < bd) { bd = d; best = [key, arg]; } };
  for (const j of st.jets) if (j.alive) tryIt(j.x, j.y, 26, j.team === me ? 'you' : 'foe');
  for (const d of st.drones) tryIt(d.x, d.y, 14, d.team === me ? 'myDrone' : 'foeDrone');
  for (const t of st.turrets) tryIt(t.x, t.y, 18, t.team === me ? 'myTurret' : 'foeTurret');
  for (const t of st.towers) tryIt(t.x, t.y, 30, t.team === me ? 'myTower' : 'foeTower');
  st.islands.forEach((I, i) => tryIt(R.MINES[i].x, R.MINES[i].y, 34, 'mine', I.owner));
  if (best) { sfx.click(); openCard(best[0], best[1]); }
}
function localInput() {
  const k = input.keys; let ix = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0), iy = (k.KeyS || k.ArrowDown ? 1 : 0) - (k.KeyW || k.ArrowUp ? 1 : 0);
  ix += input.dx; iy += input.dy; const boost = input.boost || !!(k.ShiftLeft || k.ShiftRight); const j = st.jets[me];
  if (Math.hypot(ix, iy) < 0.2) return { boost };
  if (view === 0) return V.flip ? { ax: -ix, ay: -iy, boost } : { ax: ix, ay: iy, boost };
  const a = j.h + Math.max(-1, Math.min(1, ix)) * 1.2; return { ax: Math.sin(a), ay: -Math.cos(a), boost };
}

// ---------- events -> feel ----------
function shakeAdd(a) { V.shake = Math.min(7, V.shake + a); }
function pulse(id) { const h = document.getElementById(id); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); }
function onEvents() {
  const near = (x, y, r = 220) => Math.hypot(x - V.camx, y - V.camy) < r;
  for (const e of st.ev) {
    if (e.id <= lastEv) continue; lastEv = e.id;
    if (e.k === 'shot') { if (near(e.x, e.y)) sfx.shot(e.team === me); }
    else if (e.k === 'hit') {
      V.flashes.push({ x: e.x, y: e.y, at: V.now }); for (let i = 0; i < 5; i++) V.fx.push({ k: 'spark', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 120, vy: (Math.random() - 0.5) * 120, t: 0, life: 0.18 });
      if (e.tm === me && e.on === 'jet') { shakeAdd(2.5); pulse('hurt'); sfx.hurt(); try { navigator.vibrate && navigator.vibrate(18); } catch (x) { /* */ } }
      else if (e.tm === me && e.on === 'tower') { shakeAdd(1.2); sfx.hit(); }
      else if (near(e.x, e.y)) sfx.hit();
    } else if (e.k === 'boom') {
      V.fx.push({ k: 'exp', x: e.x, y: e.y, t: 0, life: 0.6, big: e.big > 0 });
      if (e.big > 1) for (let i = 0; i < 6; i++) V.fx.push({ k: 'exp', x: e.x + (Math.random() - 0.5) * 40, y: e.y + (Math.random() - 0.5) * 40, t: -i * 0.12, life: 0.6, big: true });
      for (let i = 0; i < (e.big ? 14 : 6); i++) V.fx.push({ k: 'spark', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 220, vy: (Math.random() - 0.5) * 220, t: 0, life: 0.35 });
      for (let i = 0; i < (e.big ? 8 : 3); i++) V.fx.push({ k: 'smoke', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, t: 0, life: 1 });
      if (near(e.x, e.y, 300)) { shakeAdd(e.big > 1 ? 7 : e.big ? 4 : 1.5); sfx.boom(e.big > 0); }
      if (e.on === 'jet' && e.team !== me) { if (mode === 'solo') hitStop = 0.07; pulse('flash'); toast('Red jet shot down! +25 gold', 'good'); }
      if (e.on === 'jet' && e.team === me) toast('You were shot down. Back in 4 seconds.', 'bad');
      if (e.on === 'turret') toast(e.team === me ? 'Red wrecked one of your turrets' : 'Red turret wrecked!', e.team === me ? 'bad' : 'good');
    } else if (e.k === 'cap') {
      V.fx.push({ k: 'ring', x: e.x, y: e.y, t: 0, life: 0.6, c: e.team === me ? 10 : 26 }); sfx.capture(e.team === me);
      toast(e.team === me ? 'You took an island! +4 gold a second' : e.was === me ? 'Red took your island!' : 'Red took an island', e.team === me ? 'good' : 'bad');
    } else if (e.k === 'pay') { st.islands.forEach((I, i) => { if (I.owner === me && near(R.MINES[i].x, R.MINES[i].y, 260)) V.fx.push({ k: 'coin', x: R.MINES[i].x + 10, y: R.MINES[i].y - 14, t: 0, life: 0.6 }); }); }
    else if (e.k === 'buy') { if (e.team === me && mode !== 'guest') { sfx.buy(); toast(UPG_NAME[e.u] + (e.u === 'wingman' ? ' joined you' : ' level ' + st.teams[me].up[e.u]), 'good'); } }
    else if (e.k === 'missile') { if (near(e.x, e.y)) sfx.missile(); }
    else if (e.k === 'win') { if (!over) { over = true; saveNow(); setTimeout(endScreen, 1700); } }
  }
}
function stepFx(dt) {
  V.shake = Math.max(0, V.shake - dt * 18);
  for (const f of V.fx) { f.t += dt; if (f.t > 0 && f.vx !== undefined) { f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.92; f.vy *= 0.92; } }
  V.fx = V.fx.filter((f) => f.t < f.life); if (V.fx.length > 400) V.fx.splice(0, V.fx.length - 400);
  V.flashes = V.flashes.filter((f) => V.now - f.at < 200);
  st.jets.forEach((j, t) => { const tr = trailOf[t]; if (!j.alive || tr.life !== j.life) { tr.pts.length = 0; tr.life = j.life; if (!j.alive) return; }
    tr.tt += dt; if (tr.tt > 0.04) { tr.tt = 0; tr.pts.push([j.x - Math.sin(j.h) * 8, j.y + Math.cos(j.h) * 8]); if (tr.pts.length > 50) tr.pts.shift(); } });
  V.trails = trailOf;
  for (const j of st.jets) if (j.alive && j.hp < R.stats(st, j.team).maxHp * 0.35 && Math.random() < 0.35) V.fx.push({ k: 'smoke', x: j.x - Math.sin(j.h) * 8, y: j.y + Math.cos(j.h) * 8, vx: 0, vy: 0, t: 0, life: 0.8 });
}

// ---------- online: host runs the match, guest flies its own jet and sends it ----------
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
  const mine = st && st.jets[me], sj = s.jets[me];
  if (mine && mine.alive && sj.alive && sj.life === mine.life) for (const f of ['x', 'y', 'h', 'turn', 'bank', 'speed', 'boost']) sj[f] = mine[f];
  pendingBuys = pendingBuys.filter((b) => b.s > (s.teams[me].buyAck || 0));
  for (const b of pendingBuys) { const c = R.costOf(s, me, b.k); if (c != null) { s.teams[me].gold -= c; if (b.k !== 'wingman') s.teams[me].up[b.k]++; } }
  if (!net.gotSnap) { lastEv = s.evSeq; net.gotSnap = true; }
  st = s; net.snapAt = Date.now();
}
function hostRemoteInput() {
  const g = net.guestIn; if (!g || !g.at) return {};
  const j = st.jets[1];
  if (g.buys) for (const b of Object.values(g.buys)) if (b && b.s > (st.teams[1].buyAck || 0)) { R.buy(st, 1, b.k); st.teams[1].buyAck = b.s; }
  if (g.life !== j.life || !j.alive) return {};
  const age = Math.min(0.3, (Date.now() - net.recvAt) / 1000);
  return { remote: { x: g.x + Math.sin(g.h) * g.speed * age, y: g.y - Math.cos(g.h) * g.speed * age, h: g.h, bank: g.bank, boost: g.boost, speed: g.speed } };
}
function guestStep(dt) {
  st.t += dt;
  const j = st.jets[me]; if (j.alive) R.flyJet(j, localInput(), R.stats(st, me), dt);
  const o = st.jets[1 - me]; if (o.alive) { o.h += (o.turn || 0) * 2 * dt; o.x += Math.sin(o.h) * o.speed * dt; o.y -= Math.cos(o.h) * o.speed * dt; }
  for (const d of st.drones) { d.h += (d.turn || 0) * 3.2 * dt; d.x += Math.sin(d.h) * d.speed * dt; d.y -= Math.cos(d.h) * d.speed * dt; }
  for (const b of st.bullets) { b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt; } st.bullets = st.bullets.filter((b) => b.life > 0);
  for (const m of st.missiles) { m.x += Math.sin(m.h) * m.spd * dt; m.y -= Math.cos(m.h) * m.spd * dt; }
}
function netTick(dt) {
  const now = Date.now();
  if (mode === 'host') {
    netPause = !st.over && (!net.guestIn || now - net.recvAt > 6000);
    if ((net.sendT -= dt) <= 0) { net.sendT = 0.12; net.sendSnap({ j: snapJSON(), at: now }); }
  } else {
    netPause = !st.over && (!net.gotSnap || now - net.snapAt > 6000);
    if ((net.sendT -= dt) <= 0) { net.sendT = 0.1; const j = st.jets[me]; net.sendIn({ x: +j.x.toFixed(1), y: +j.y.toFixed(1), h: +j.h.toFixed(3), bank: +j.bank.toFixed(2), boost: +j.boost.toFixed(2), speed: +j.speed.toFixed(1), life: j.life, buys: pendingBuys.slice(-6), at: now }); }
  }
  if ((net.touchT -= dt) <= 0) { net.touchT = 30; lobby.touch(roomInfo.id, roomInfo.name, me === 0 ? 'p1' : 'p2'); }
  const bn = $('#banner'); bn.textContent = netPause ? (mode === 'host' ? 'Waiting for the other pilot…' : 'Waiting for the host…') : ''; bn.classList.toggle('show', netPause);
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
      }
    }
    onEvents(); stepFx(dt);
    const j = st.jets[me], home = R.HOMES[me];
    const tx = j.alive ? j.x + Math.sin(j.h) * 26 : home.x, ty = j.alive ? j.y - Math.cos(j.h) * 26 : home.y, k = Math.min(1, dt * 6);
    V.camx += (tx - V.camx) * k; V.camy += (ty - V.camy) * k;
    const shop = document.getElementById('shop'); V.bottomPad = shop ? Math.round(shop.offsetHeight * G.H / innerHeight) : 0;
    if (view === 0 || !j.alive) renderTop(st, V); else if (view === 1) renderChase(st, V, j); else renderCockpit(st, V, j);
    present();
    if ((hudT -= dt) <= 0) { hudT = 0.12; updateHud(); if (cardOpen && cardOpen.paint) cardOpen.paint(); }
  }
  // start-screen backdrop (Art Director: the start screen was empty and dark): a dimmed top-down play scene until a match begins
  if (!st) { if (!backdrop) backdrop = makeBackdrop(); backdrop.now = now; renderAttract(backdrop); present(); }
  requestAnimationFrame(frame);
}
let backdrop = null;
function makeBackdrop() {
  const b = R.newGame({ mode: 'solo' });
  b.islands[0].owner = 0; b.islands[1].owner = 1; b.islands[2].cap = 0; b.islands[2].p = 0.6;
  b.jets[0].x = 420; b.jets[0].y = 380; b.jets[0].h = 1.9; b.jets[0].bank = 0.6;
  b.jets[1].x = 640; b.jets[1].y = 330; b.jets[1].h = 2.6;
  return { st: b, me: 0, flip: false, camx: 512, camy: 560, shake: 0, now: 0, fx: [], flashes: [], trails: [], sx: 0, sy: 0, bottomPad: 0 };
}

// ---------- start ----------
let lobby;
function beginMatch() {
  V.me = me; V.flip = me === 1; const j = st.jets[me]; V.camx = j.x; V.camy = j.y; lastEv = st.evSeq; over = !!st.over;
  $('#ui').hidden = false; updateHud();
  document.body.classList.add('inmatch');
  if (st.over) setTimeout(endScreen, 300);
}
function startSolo(resume, lv) {
  mode = 'solo'; me = 0; aiMem = newAiMem(); level = lv || (resume && resume.level) || 'normal';
  st = resume || R.newGame({ level, mode: 'solo' }); st.level = level; over = false; uiPause = false;
  document.querySelectorAll('.screen').forEach((s) => s.remove()); beginMatch(); saveNow();
  if (!resume) toast('Drag to steer. Circle a gold island to take it!');
}
async function startOnline(res) {
  roomInfo = { id: res.id || res.room.code, name: res.name }; me = res.me === 'p1' ? 0 : 1; mode = me === 0 ? 'host' : 'guest';
  let saved = null; try { saved = await res.room.get('st'); } catch (e) { /* offline */ }
  if (saved && saved.j) { try { st = JSON.parse(saved.j); } catch (e) { st = null; } }
  if (!st) st = R.newGame({ mode: 'online' });
  startNet(); beginMatch(); if (mode === 'host') saveNow();
  toast('You are Blue. Drag to steer!');
}
(async () => {
  await loadArt(); await new Promise((r) => setTimeout(r, 20)); buildWorld(); buildHud();
  $('#boot').remove(); requestAnimationFrame(frame);
  lobby = createLobby({ db: DB_ROOT, gameKey: 'skyIslands', title: 'Sky Islands', tagline: 'Jets, gold islands and one tower to wreck',
    rules: [{ icon: 'rotate', label: 'Circle islands' }, { icon: 'star', label: 'Earn gold' }, { icon: 'zap', label: 'Upgrade' }, { icon: 'bomb', label: 'Wreck tower' }],
    icon, audio: sfx, toast: (m) => toast(m, 'bad'), minPlayers: 2, maxPlayers: 2, onBack: () => { location.href = '../'; } });
  const res = await lobby.start();
  if (res.bot) { if (res.resume) startSolo(res.resume); else { const lv = await askLevel(); startSolo(null, lv); } }
  else await startOnline(res);
})();
window.__where = (x, y) => { const s = V.flip ? -1 : 1, bx = G.W / 2 + s * (x - V.camx), by = G.H / 2 + s * (y - V.camy), r = cv.getBoundingClientRect(); return [bx / G.W * r.width, by / G.H * r.height]; };
window.__si = { st: () => st, me: () => me, mode: () => mode, R, buy: (k) => doBuy(k), set: (fn) => fn(st, R), view: () => view, paused: () => uiPause || netPause, openCard };
