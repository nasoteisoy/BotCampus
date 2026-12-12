// Moon Survivor: top-down moon phone shooter. Your astronaut fires at the nearest alien on its own. Move with the joystick or turn on
// Auto-walk. Waves of blobs, bug-eyes and brutes drop gems; spend them in the shop between waves. Single player, saved best.
import { icon } from '../shared/icons.js';
import * as R from './rules.js';
import { loadArt, draw, toWorld, pic, bigPic, picIsArt, bigPicIsArt, gunPic, gunIsArt, box, gp } from './gfx.js';
import { createSfx } from './sfx.js';

const sfx = createSfx();
const $ = (s, r = document) => r.querySelector(s);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SAVE_KEY = 'moonSurvivor:save', AUTO_KEY = 'moonSurvivor:auto';
const CUR = 'Gems', cur = CUR.toLowerCase(); // one word for the gold currency (Art's crystal, shown gold)
document.body.insertAdjacentHTML('beforeend', '<canvas id="c"></canvas><div id="ui" hidden></div><div id="joy"><i></i></div><div id="hurt"></div><div id="toast"></div><div id="boot"><div class="dots"><span></span><span></span><span></span></div></div>');
const cv = $('#c'), g = cv.getContext('2d');
const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;

let st = R.newGame(1), screenEl = null, cardOpen = null, autoWalk = localStorage.getItem(AUTO_KEY) !== '0', saveData = loadSave(), shopTimer = 0, overTimer = 0, speedMul = 1;
const V = { w: 0, h: 0, dpr: 1, D: 1, sd: 1, tx: 0, ty: 0, lastStep: -2, area: { x: 0, y: 62, w: 390, h: 710 }, now: 0, fx: [], trauma: 0, shakeX: 0, shakeY: 0, stop: 0, cam: { x: 0, y: 0 } };
function loadSave() { try { return Object.assign({ bestWave: 0, bestScore: 0, runs: 0 }, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) { return { bestWave: 0, bestScore: 0, runs: 0 }; } }
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(saveData)); } catch (e) { /* storage full */ } }
function bestNow() { let nb = false; if (st.wave > saveData.bestWave) { saveData.bestWave = st.wave; nb = true; } if (st.score > saveData.bestScore) { saveData.bestScore = st.score; nb = true; } writeSave(); return nb; }
let toastT = 0;
function toast(msg, kind = '') { const t = $('#toast'); t.className = 'show ' + kind; t.textContent = msg; clearTimeout(toastT); toastT = setTimeout(() => { t.className = ''; }, 2000); }
function banner(txt, kind = '') { const b = $('#banner'); if (!b) return; b.className = ''; b.textContent = txt; void b.offsetWidth; b.className = 'show ' + kind; }
function pulse(id) { const h = document.getElementById(id); if (!h) return; h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); }
const paused = () => !!(cardOpen || screenEl);

// ---------- layout ----------
function layout() {
  const w = innerWidth, h = innerHeight, land = w > h && h < 600; V.dpr = Math.min(3, devicePixelRatio || 1); V.D = Math.max(1, Math.round(V.dpr)); V.w = w; V.h = h; // art px = D*SCALE device px, always a whole number
  cv.width = Math.round(w * V.dpr); cv.height = Math.round(h * V.dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px';
  document.body.classList.toggle('land', land);
  const top = land ? 50 : 62, bot = land ? 0 : 72; V.area = { x: 0, y: top, w, h: h - top - bot };
}
addEventListener('resize', layout);

// ---------- icons, pictures ----------
const img = (k, w) => '<img class="' + (picIsArt(k) ? 'smooth' : 'px') + ' portrait" src="' + pic(k, w) + '" alt="">';
const gimg = (id) => '<img class="' + (gunIsArt(id) ? 'smooth' : 'px') + ' gunic" src="' + gunPic(id) + '" alt="">';
const UPIC = { dmg: ['zap', ''], rate: ['pulse', ''], speed: ['boot', ''], hp: ['heart', 'green'], heal: ['cross', 'green'] };
const upicon = (id, sz = 36) => icon(UPIC[id][0], sz);

// ---------- HUD ----------
function buildHud() {
  const coinImg = pic('coin', 30); const ui = $('#ui'); ui.innerHTML = '';
  ui.append(el('<div id="top">' +
    '<button class="tb hp" id="tHp" aria-label="Health"><span style="color:#5cf08a">' + icon('heart', 26) + '</span><span class="tc"><b id="hp">100</b><span class="tl">HP</span><span class="hbar"><i class="me" id="hpBar"></i></span></span></button>' +
    '<button class="tb gold" id="tCoins" aria-label="Gems"><img class="px" src="' + coinImg + '" alt=""><span class="tc"><b id="coins">0</b><span class="tl">' + CUR + '</span></span></button>' +
    '<button class="tb wave" id="tWave" aria-label="Wave"><span style="color:#ffd23c">' + icon('sword', 24) + '</span><span class="tc"><b id="waveN">1</b><span class="tl">Wave</span><span class="hbar"><i class="foe" id="waveBar"></i></span></span></button>' +
    '<button class="sb" id="bHelp">' + icon('help', 22) + '<em>Help</em></button><button class="sb" id="bMenu">' + icon('menu', 22) + '<em>Menu</em></button></div>'));
  ui.append(el('<div id="bot"><button class="ub" id="bAuto" aria-label="Auto-walk">' + icon('walk', 24) + '<span class="two"><em>Auto-walk</em><small id="autoS">On</small></span></button>' +
    '<button class="ub" id="bGun" aria-label="Weapon"><img id="gunImg" class="smooth" src="' + gunPic('blaster') + '" alt=""><span class="two"><em id="gunN">Rifle</em><small>Weapon</small></span></button>' +
    '<button class="tb" id="tScore" aria-label="Score"><span style="color:#ffd23c">' + icon('trophy', 22) + '</span><span class="tc"><b id="score">0</b><span class="tl">Score</span></span></button></div>'));
  ui.append(el('<div id="banner"></div>'));
  $('#tHp').onclick = () => openCard('hp'); $('#tCoins').onclick = () => openCard('coins'); $('#tWave').onclick = () => openCard('wave'); $('#tScore').onclick = () => openCard('score');
  $('#bHelp').onclick = () => { sfx.click(); openHelp(); }; $('#bMenu').onclick = () => { sfx.click(); openMenu(); };
  $('#bAuto').onclick = () => { sfx.click(); setAuto(!autoWalk); openCard('auto'); }; $('#bGun').onclick = () => { sfx.click(); openCard('gun', { id: st.player.gun }); };
  setAuto(autoWalk, true);
}
function setAuto(v, quiet) { autoWalk = v; localStorage.setItem(AUTO_KEY, v ? '1' : '0'); const b = $('#bAuto'); if (!b) return; b.classList.toggle('sel', v); $('#autoS').textContent = v ? 'On' : 'Off'; if (!quiet) sfx.click(); }
let shown = {};
function updateHud() {
  const p = st.player, set = (id, v) => { if (shown[id] !== v) { shown[id] = v; const e = $('#' + id); if (e) e.textContent = v; } };
  set('hp', Math.max(0, Math.ceil(p.hp))); set('coins', st.coins); set('waveN', st.wave || 1); set('score', st.score);
  const f = p.hp / p.max; $('#hpBar').style.width = Math.max(0, f * 100) + '%'; $('#hpBar').classList.toggle('low', f < 0.3); $('#tHp').classList.toggle('low', f < 0.3 && st.phase === 'play');
  const tot = st.spawn.total || 1; $('#waveBar').style.width = (st.phase === 'play' ? 100 * R.enemiesLeft(st) / tot : 0) + '%';
  set('gunN', R.GUNS[p.gun].name); if (shown.gunImg !== p.gun) { shown.gunImg = p.gun; const gi = $('#gunImg'); gi.src = gunPic(p.gun); gi.className = gunIsArt(p.gun) ? 'smooth' : ''; }
  $('#hurt').classList.toggle('low', f < 0.3 && st.phase === 'play' && !screenEl);
}

// ---------- tap cards ----------
const chk = (p) => ({ p }); const L = (...a) => a.map(chk);
const INFO = {
  blob: () => ({ t: 'Blob', pic: img('blob', 116), say: 'A hopping green blob. It rushes at you and hurts you when it touches you.', sub: 'Health ' + R.enemyHp('blob', Math.max(1, st.wave)) + ' · Drops ' + R.coinValue('blob', Math.max(1, st.wave)) + ' ' + cur, good: L('Low health', 'Drops ' + cur), bad: L('Hurts on touch', 'Comes in crowds') }),
  eye: () => ({ t: 'Bug-eye', pic: img('eye', 116), say: 'A purple bug-eye. It keeps its distance and spits red goo at you. Sidestep the goo.', sub: 'Health ' + R.enemyHp('eye', Math.max(2, st.wave)) + ' · Drops ' + R.coinValue('eye', 2) + ' ' + cur, good: L('Slow mover', 'Good ' + cur + ' drop'), bad: L('Goo hurts', 'Shoots from afar') }),
  brute: () => ({ t: 'Brute', pic: img('brute', 116), say: 'A huge red brute. It flashes red, then charges at you very fast. Dodge sideways.', sub: 'Health ' + R.enemyHp('brute', Math.max(3, st.wave)) + ' · Drops ' + R.coinValue('brute', 3) + ' ' + cur, good: L('Huge ' + cur + ' drop', 'Slow until it charges'), bad: L('Lots of health', 'Charges fast') }),
  coin: () => ({ t: 'Gem', pic: img('coin', 116), say: 'A gold gem dropped by an alien. Walk close and it flies to you.', sub: 'Spend ' + cur + ' in the shop between waves.', good: L('Buys blasters', 'Buys upgrades'), bad: [] }),
  medkit: () => ({ t: 'Med pack', pic: img('medkit', 116), say: 'A first-aid box. Walk over it to heal 25 health.', sub: 'It disappears after a few seconds.', good: L('+25 health'), bad: L('Does not last') }),
  you: () => ({ t: 'You', pic: img('astro', 116), say: 'Your astronaut. The blaster aims and fires at the nearest alien by itself.', sub: 'Blue ring = you.', good: L('Auto-aim', 'Auto-fire'), bad: L('Every hit costs health') }),
  hp: () => ({ t: 'Health', pic: icon('heart', 70), say: 'How much damage you can still take. At 0 the run is over.', sub: Math.ceil(st.player.hp) + ' of ' + st.player.max, good: L('Med packs heal', 'Shop: Heal, Max HP'), bad: L('Touches and goo hurt') }),
  coins: () => ({ t: CUR, pic: img('coin', 116), say: CUR + ' buy blasters and upgrades in the shop after each wave.', sub: st.coins + ' ' + cur + ' now', good: L('Aliens drop ' + cur, 'Wave bonus'), bad: [] }),
  wave: () => ({ t: 'Wave', pic: icon('sword', 70), say: 'Beat every alien to clear the wave. Waves keep getting bigger.', sub: 'Wave ' + (st.wave || 1) + (st.phase === 'play' ? ' · ' + R.enemiesLeft(st) + ' aliens left' : ''), good: L('Clear it for a bonus'), bad: L('Bug-eyes from wave 2', 'Brutes on waves 3, 5, 6') }),
  score: () => ({ t: 'Score', pic: icon('trophy', 70), say: 'Points for every alien, gem and cleared wave. Your best score is saved.', sub: 'Best ' + saveData.bestScore + ' · Best wave ' + saveData.bestWave, good: L('Bigger aliens, more points'), bad: [] }),
  auto: () => ({ t: 'Auto-walk', pic: icon('walk', 70), say: autoWalk ? 'On. Your astronaut walks around by itself and dodges aliens. Drag to steer yourself.' : 'Off. Drag on the screen to move your astronaut.', sub: 'Now ' + (autoWalk ? 'On' : 'Off') + ' · Tap the button to switch.', good: L('Hands-free', 'Grabs nearby ' + cur), bad: L('Not perfect at dodging') }),
  gun: ({ id }) => { const G = R.GUNS[id], per = G.pellets > 1 ? ' x' + G.pellets : ''; const say = { blaster: 'Your starting moon blaster. Steady shots with good range.', zapper: 'A rapid zapper. Lots of small zaps very fast.', scatter: 'Blasts a spread of bolts. Great up close.', rail: 'A rail beam. Fast, far, and its bolts go through the first alien.' }[id];
    const good = { blaster: L('Accurate', 'Good range'), zapper: L('Very fast fire'), scatter: L('Big close damage', 'Hits crowds'), rail: L('Fast and far', 'Pierces aliens') }[id], bad = { blaster: L('Slowish fire'), zapper: L('Low damage each shot', 'Short range'), scatter: L('Very short range', 'Slow reload'), rail: L('Costs the most') }[id];
    return { t: G.name, pic: gimg(id), say, sub: 'Damage ' + Math.round(R.GUNS[id].dmg * R.dmgMul(st)) + per + ' · ' + (R.GUNS[id].rate * R.rateMul(st)).toFixed(1) + ' shots/s · Range ' + G.range, good, bad, shop: id }; },
  up: ({ id }) => { const U = R.UPS[id], lv = R.upLevel(st, id), say = { dmg: 'Every bolt hits harder.', rate: 'Your blaster fires faster.', speed: 'Your astronaut walks faster, so it is easier to dodge.', hp: 'Adds 20 max health and heals you 20 right now.' }[id];
    const now = id === 'hp' ? st.player.max + ' max HP' : '+' + Math.round(U.step * lv * 100) + '% now'; const nxt = lv >= U.max ? 'Top level' : id === 'hp' ? 'Next: ' + (st.player.max + 20) + ' max HP' : 'Next: +' + Math.round(U.step * (lv + 1) * 100) + '%';
    return { t: U.name, pic: upicon(id, 64), say, sub: now + ' · ' + nxt, good: { dmg: L('Kills faster'), rate: L('More shots'), speed: L('Easier dodging'), hp: L('Survive longer') }[id], bad: L('Price goes up each level'), lv, max: U.max, shop: id }; },
  heal: () => ({ t: 'Heal', pic: icon('cross', 64), say: 'Heals half of your max health right now.', sub: 'Health ' + Math.ceil(st.player.hp) + ' of ' + st.player.max, good: L('+' + Math.round(st.player.max * R.HEAL.frac) + ' health'), bad: L('Costs ' + cur + ' every time'), shop: 'heal' }),
  joy: () => ({ t: 'Joystick', pic: icon('joystick', 64), say: 'Touch and drag anywhere to walk. Let go to stop. Auto-walk does it for you.', sub: 'On a computer use W A S D or the arrow keys.', good: L('Works anywhere on screen'), bad: [] }),
};
function openCard(key, arg = {}) {
  closeCard(); sfx.unlock(); const cd = INFO[key](arg);
  const lvl = cd.max ? '<div class="lv"><b>Lv ' + cd.lv + '/' + cd.max + '</b></div>' : '';
  const sh = el('<div class="sheet" role="dialog"><div class="sh-pic">' + cd.pic + '</div><div class="sh-body"><h3>' + esc(cd.t) + '</h3><p>' + esc(cd.say) + '</p>' + (cd.sub ? '<p class="sm">' + esc(cd.sub) + '</p>' : '') + lvl +
    '<div class="chips">' + cd.good.map((x) => '<span class="chipg good">' + icon('check', 16) + '<span>' + esc(x.p) + '</span></span>').join('') + cd.bad.map((x) => '<span class="chipg bad">' + icon('alert', 16) + '<span>' + esc(x.p) + '</span></span>').join('') + '</div></div>' +
    '<div class="sh-acts"><button class="btn" id="cRead">' + icon('sound', 22) + '<em>Read</em></button><span class="grow"></span><button class="btn" id="cClose">' + icon('x', 22) + '<em>Close</em></button></div></div>');
  document.body.append(sh); cardOpen = sh; const acts = $('.sh-acts', sh), grow = $('.grow', acts);
  $('#cRead', sh).onclick = () => speak(cd.t + '. ' + cd.say + (cd.good.length ? ' Good for you: ' + cd.good.map((x) => x.p).join(', ') + '.' : '') + (cd.bad.length ? ' Watch out: ' + cd.bad.map((x) => x.p).join(', ') + '.' : ''));
  $('#cClose', sh).onclick = () => { sfx.click(); closeCard(); };
  if (cd.shop) { const id = cd.shop, ps = shopState(id); const b = el('<button class="btn primary' + (ps.poor ? ' poor' : '') + '" id="cBuy"' + (ps.off ? ' disabled' : '') + '>' + (ps.coin ? '<i class="cdot"></i>' : '') + esc(ps.label) + '</button>'); b.onclick = () => doBuy(id, key, arg); acts.insertBefore(b, grow); }
}
function closeCard() { if (cardOpen) { cardOpen.remove(); cardOpen = null; } try { speechSynthesis.cancel(); } catch (e) { /* no voice */ } }
function speak(text) { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; speechSynthesis.speak(u); } catch (e) { /* no voice */ } }
function shopState(id) {
  const p = st.player, pr = R.price(st, id), can = (c) => st.coins >= c;
  if (R.GUNS[id]) { if (p.owned.includes(id)) return p.gun === id ? { label: 'Equipped', off: true } : { label: 'Equip', poor: false }; return { label: 'Buy · ' + pr, coin: true, poor: !can(pr) }; }
  if (id === 'heal') return p.hp >= p.max ? { label: 'Health is full', off: true } : { label: 'Heal · ' + pr, coin: true, poor: !can(pr) };
  return pr == null ? { label: 'Top level', off: true } : { label: 'Buy · ' + pr, coin: true, poor: !can(pr) };
}
const WHY = { coins: (r) => 'Need ' + r.need + ' more ' + cur, max: () => 'Already at the top level', full: () => 'Health is already full', phase: () => 'Shop opens between waves', equipped: () => 'Already equipped' };
function doBuy(id, key, arg) {
  const r = R.buy(st, id); if (!r.ok) { sfx.no(); toast(WHY[r.why] ? WHY[r.why](r) : 'Not now', 'bad'); return; }
  sfx.buy(); if (id === 'heal') sfx.heal(); toast(r.equip ? 'Equipped ' + R.GUNS[id].name : 'Bought ' + (R.GUNS[id] ? R.GUNS[id].name : id === 'heal' ? 'Heal' : R.UPS[id].name), 'good'); refreshShop(); openCard(key, arg);
}

// ---------- screens ----------
function screen(cls = '') { closeScreen(); const s = el('<div class="screen ' + cls + '"></div>'); document.body.append(s); screenEl = s; return s; }
function closeScreen() { if (screenEl) { screenEl.remove(); screenEl = null; } closeCard(); }
const coinDot = '<i></i>';
function openTitle() {
  document.body.classList.remove('inmatch'); $('#ui').hidden = true;
  const s = screen('title-screen');
  s.innerHTML = '<div class="title">Moon Survivor</div><img class="endpic ' + (bigPicIsArt('astro') ? 'smooth' : 'px portrait') + '" src="' + bigPic('astro') + '" alt=""><div class="sub">Blast the aliens. Spend ' + cur + ' on blasters.</div>' +
    '<div class="sub">Best wave <b>' + saveData.bestWave + '</b> · Best score <b>' + saveData.bestScore + '</b></div>' +
    '<div class="col"><button class="btn primary" id="tPlay">' + icon('play', 24) + 'Play</button><button class="btn" id="tHelp">' + icon('help', 22) + '<span class="lk-t">How to play</span></button></div>';
  $('#tPlay', s).onclick = () => { sfx.unlock(); sfx.click(); startRun(); }; $('#tHelp', s).onclick = () => { sfx.click(); openHelp(() => openTitle()); };
}
function openMenu() {
  if (screenEl) return; const s = screen('menu');
  s.innerHTML = '<div class="title">Paused</div><div class="col"><button class="btn primary" id="mRes">' + icon('play', 24) + 'Resume</button><button class="btn" id="mHelp">' + icon('help', 22) + '<span class="lk-t">How to play</span></button>' +
    '<button class="btn" id="mSnd">' + icon(sfx.muted ? 'mute' : 'sound', 22) + '<span class="lk-t">Sound: ' + (sfx.muted ? 'Off' : 'On') + '</span></button><button class="btn" id="mQuit">' + icon('home', 22) + '<span class="lk-t">Quit run</span></button></div>' +
    '<div class="sub">Best wave <b>' + saveData.bestWave + '</b> · Best score <b>' + saveData.bestScore + '</b></div>';
  $('#mRes', s).onclick = () => { sfx.click(); closeScreen(); }; $('#mHelp', s).onclick = () => { sfx.click(); openHelp(() => openMenu()); };
  $('#mSnd', s).onclick = () => { sfx.toggle(); sfx.click(); closeScreen(); openMenu(); }; $('#mQuit', s).onclick = () => { sfx.click(); bestNow(); clearTimeout(shopTimer); clearTimeout(overTimer); st = R.newGame(1); openTitle(); };
}
function openHelp(back) {
  const s = screen('help'); const tile = (k, label, ic) => '<button class="tile" data-k="' + k + '">' + ic + '<em>' + label + '</em></button>';
  s.innerHTML = '<div class="hwrap"><div class="row" style="justify-content:flex-start"><button class="btn" id="hBack">' + icon('back', 22) + '<em>Back</em></button><div class="title" style="font-size:24px">How to play</div></div>' +
    '<div class="hstep"><div class="hp">' + icon('joystick', 40) + '</div><div><b>Move</b><span>Drag anywhere to walk. Or turn on Auto-walk.</span></div></div>' +
    '<div class="hstep"><div class="hp">' + icon('gun', 40) + '</div><div><b>Shoot</b><span>Your blaster fires at the nearest alien by itself.</span></div></div>' +
    '<div class="hstep"><div class="hp"><img class="px" src="' + pic('coin', 52) + '" alt=""></div><div><b>' + CUR + '</b><span>Aliens drop gems. Walk close to grab them.</span></div></div>' +
    '<div class="hstep"><div class="hp">' + icon('cross', 40) + '</div><div><b>Shop</b><span>After each wave, buy blasters and upgrades.</span></div></div>' +
    '<div class="sec">Aliens · tap for info</div><div class="hgrid">' + tile('blob', 'Blob', img('blob', 52)) + tile('eye', 'Bug-eye', img('eye', 52)) + tile('brute', 'Brute', img('brute', 52)) + '</div>' +
    '<div class="sec">Pickups and you</div><div class="hgrid">' + tile('coin', 'Gem', img('coin', 52)) + tile('medkit', 'Med pack', img('medkit', 52)) + tile('you', 'You', img('astro', 52)) + '</div>' +
    '<div class="sec">Controls</div><div class="hgrid">' + tile('joy', 'Joystick', icon('joystick', 30)) + tile('auto', 'Auto-walk', icon('walk', 30)) + tile('gun', 'Weapon', icon('gun', 30)) + '</div>' +
    '<div class="sec">Colors</div><div class="hgrid" style="grid-template-columns:repeat(4,1fr)"><div class="tile" style="border-color:#4aa3e6;color:#9fd0f7">Blue<br>You</div><div class="tile" style="border-color:#e03c32;color:#ffc0b8">Red<br>Danger</div><div class="tile" style="border-color:#5cf08a;color:#b9f7c9">Green<br>Good</div><div class="tile" style="border-color:#ffd23c;color:#ffd23c">Gold<br>' + CUR + '</div></div></div>';
  $('#hBack', s).onclick = () => { sfx.click(); closeScreen(); if (back) back(); };
  s.querySelectorAll('.tile[data-k]').forEach((b) => { b.onclick = () => { sfx.click(); const k = b.dataset.k; openCard(k, k === 'gun' ? { id: st.player.gun } : {}); }; });
}
function openShop() {
  if (st.over) return; const s = screen('shop'); s.innerHTML = ''; renderShop(s);
}
function renderShop(s) {
  const top = s.scrollTop, n = st.wave + 1, c = R.waveCounts(n), p = st.player;
  const gtile = (id) => { const ps = shopState(id), on = p.gun === id; const price = p.owned.includes(id) ? (on ? 'Equipped' : 'Owned') : R.GUNS[id].cost; return '<button class="tile' + (ps.poor ? ' poor' : '') + (on ? ' on' : '') + '" data-g="' + id + '">' + gimg(id) + '<em>' + R.GUNS[id].name + '</em><span class="cost">' + (typeof price === 'number' ? coinDot + price : price) + '</span></button>'; };
  const utile = (id) => { const pr = R.price(st, id), lv = R.upLevel(st, id), U = R.UPS[id]; return '<button class="tile green-' + (UPIC[id][1] ? 'y' : 'n') + (UPIC[id][1] ? ' green' : '') + (pr != null && st.coins < pr ? ' poor' : '') + '" data-u="' + id + '">' + upicon(id, 44) + '<em>' + U.name + '</em><span class="lvl">Lv ' + lv + '/' + U.max + '</span><span class="cost">' + (pr == null ? 'Max' : coinDot + pr) + '</span></button>'; };
  const heal = '<button class="tile green' + (p.hp >= p.max ? ' on' : st.coins < R.HEAL.cost ? ' poor' : '') + '" data-u="heal">' + icon('cross', 44) + '<em>Heal</em><span class="cost">' + (p.hp >= p.max ? 'Full' : coinDot + R.HEAL.cost) + '</span></button>';
  const prev = [['blob', 'Blob'], ['eye', 'Bug-eye'], ['brute', 'Brute']].filter(([k]) => c[k] > 0).map(([k, nm]) => '<button class="tile" data-e="' + k + '">' + img(k, 52) + '<em>' + nm + ' x' + c[k] + '</em></button>').join('');
  s.innerHTML = '<div class="hwrap"><div class="title" style="font-size:26px">Wave ' + st.wave + ' clear!</div>' +
    '<div class="shead"><span class="chip gold"><img class="px" src="' + pic('coin', 34) + '" alt="">' + st.coins + ' ' + cur + '</span><span class="chip green">' + icon('heart', 18) + 'HP ' + Math.ceil(p.hp) + '/' + p.max + '</span></div>' +
    '<div class="sec">Blasters · tap to buy</div><div class="sgrid two">' + R.GUN_IDS.map(gtile).join('') + '</div>' +
    '<div class="sec">Upgrades</div><div class="sgrid">' + ['dmg', 'rate', 'speed', 'hp'].map(utile).join('') + heal + '</div>' +
    '<div class="sec">Next: wave ' + n + '</div><div class="prev">' + prev + '</div>' +
    '<div class="shopgo"><button class="btn primary" id="sGo">' + icon('play', 24) + 'Start wave ' + n + '</button></div></div>';
  s.querySelectorAll('[data-g]').forEach((b) => { b.onclick = () => { sfx.click(); openCard('gun', { id: b.dataset.g }); }; });
  s.querySelectorAll('[data-u]').forEach((b) => { b.onclick = () => { sfx.click(); const id = b.dataset.u; id === 'heal' ? openCard('heal') : openCard('up', { id }); }; });
  s.querySelectorAll('[data-e]').forEach((b) => { b.onclick = () => { sfx.click(); openCard(b.dataset.e); }; });
  $('#sGo', s).onclick = () => { sfx.unlock(); sfx.click(); closeScreen(); beginWave(); };
  s.scrollTop = top;
}
function refreshShop() { if (screenEl && screenEl.classList.contains('shop')) renderShop(screenEl); }
function openEnd() {
  const nb = bestNow(); const s = screen('end'); document.body.classList.remove('inmatch');
  s.innerHTML = '<div class="title lose">Game over</div><img class="endpic ' + (bigPicIsArt('astro') ? 'smooth' : 'px portrait') + '" src="' + bigPic('astro') + '" alt="">' + (nb ? '<div class="sub"><b>New best!</b></div>' : '') +
    '<div class="stats"><div><b>' + st.wave + '</b><span>Wave reached</span><span class="best">Best ' + saveData.bestWave + '</span></div><div><b>' + st.score + '</b><span>Score</span><span class="best">Best ' + saveData.bestScore + '</span></div><div><b>' + st.stats.kills + '</b><span>Aliens beaten</span></div><div><b>' + st.stats.spent + '</b><span>Gems spent</span></div></div>' +
    '<div class="col"><button class="btn primary" id="eAgain">' + icon('rotate', 22) + 'Play again</button><button class="btn" id="eTitle">' + icon('home', 22) + '<span class="lk-t">Title</span></button></div>';
  $('#eAgain', s).onclick = () => { sfx.click(); startRun(); }; $('#eTitle', s).onclick = () => { sfx.click(); st = R.newGame(1); openTitle(); };
}

// ---------- run control ----------
function startRun() {
  clearTimeout(shopTimer); clearTimeout(overTimer); closeScreen(); st = R.newGame((Math.random() * 4294967296) >>> 0); V.fx = []; V.trauma = 0; saveData.runs++; writeSave();
  document.body.classList.add('inmatch'); $('#ui').hidden = false; shown = {}; beginWave();
}
function beginWave() { R.startWave(st); }

// ---------- input ----------
const keys = new Set(); let drag = null, joy = null;
addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (cardOpen) closeCard(); else if (screenEl && screenEl.classList.contains('menu')) closeScreen(); else if (!screenEl && $('#ui') && !$('#ui').hidden) openMenu(); return; } const k = e.key.toLowerCase(); if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys.add(k); e.preventDefault(); } });
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => keys.clear());
const joyEl = $('#joy');
cv.addEventListener('pointerdown', (e) => { sfx.unlock(); if (drag) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: false }; cv.setPointerCapture(e.pointerId); });
cv.addEventListener('pointermove', (e) => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) > 9) { drag.moved = true; joyEl.style.left = drag.x + 'px'; joyEl.style.top = drag.y + 'px'; joyEl.classList.add('on'); }
  if (drag.moved) { const m = Math.min(1, Math.hypot(dx, dy) / 48), a = Math.atan2(dy, dx); joy = { x: Math.cos(a) * m, y: Math.sin(a) * m }; const k = $('i', joyEl); k.style.transform = 'translate(' + Math.cos(a) * m * 40 + 'px,' + Math.sin(a) * m * 40 + 'px)'; } });
const up = (e) => { if (!drag || e.pointerId !== drag.id) return; const tap = !drag.moved && performance.now() - drag.t < 600, x = drag.x, y = drag.y; drag = null; joy = null; joyEl.classList.remove('on'); if (tap && e.type === 'pointerup') pick(x, y); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
function pick(cx, cy) {
  // w is in screen-world px (ground y is squashed by R.PY); every sprite's tap box hangs off its feet point
  if (screenEl || cardOpen || !st) return; const w = toWorld(V, cx, cy), inb = (key, fx, fy, pad = 6) => { const b = box(key); return b && w.x >= fx + b.l - pad && w.x <= fx + b.r + pad && w.y >= fy + b.t - pad && w.y <= fy + b.b + pad; };
  let best = null, by = -1e9; for (const e of st.enemies) { if (inb(e.k, e.x, e.y * R.PY) && e.y > by) { by = e.y; best = e.k; } }
  if (best) { sfx.click(); return openCard(best); }
  for (const c of st.pickups) if (inb(c.t === 'coin' ? 'gem' : 'med', c.x, c.y * R.PY, 10)) { sfx.click(); return openCard(c.t); }
  if (inb('astro', st.player.x, st.player.y * R.PY)) { sfx.click(); return openCard('you'); }
}
function moveVec() {
  if (joy) return joy; let x = 0, y = 0; if (keys.has('a') || keys.has('arrowleft')) x--; if (keys.has('d') || keys.has('arrowright')) x++; if (keys.has('w') || keys.has('arrowup')) y--; if (keys.has('s') || keys.has('arrowdown')) y++;
  if (x || y) { const l = Math.hypot(x, y); return { x: x / l, y: y / l }; } return autoWalk ? R.autoDir(st) : { x: 0, y: 0 };
}

// ---------- juice ----------
const addFx = (o) => { if (V.fx.length < 400) V.fx.push(Object.assign({ vx: 0, vy: 0, life: 0.4, size: 2, c: 'rgba(255,220,100,A)' }, o, { max: o.life || 0.4 })); };
function sparks(x, y, n, c, sp = 90) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 30 + Math.random() * sp; addFx({ k: 's', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.22 + Math.random() * 0.15, size: 1.8, c: c || 'rgba(255,226,120,A)' }); } }
function dust(x, y, n) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; addFx({ k: 'dust', x, y, vx: Math.cos(a) * 28, vy: Math.sin(a) * 28, life: 0.5, size: 6 + Math.random() * 4 }); } }
const shake = (a) => { if (!RM) V.trauma = Math.min(1, V.trauma + a); };
const anim = (img, n, fps, x, y) => addFx({ k: 'anim', img, n, fps, x, y, life: n / fps }); // x,y are screen-world px (use gp())
const BODY = { blob: 14, eye: 26, brute: 40 }; // rough body-centre height above the feet, for hit sparks and poofs
function onEvents() {
  for (const e of st.ev) {
    if (e.k === 'shoot') { sfx.shoot(e.gun); const m = gp(e.x + Math.cos(e.a) * 16, e.y + Math.sin(e.a) * 16, 30); anim('muzzle', 3, 24, m.x, m.y); if (e.gun === 'scatter') shake(0.12); }
    else if (e.k === 'hit') { sfx.hit(); const m = gp(e.x, e.y, BODY[e.kind]); anim('spark', 4, 20, m.x, m.y); if (V.fx.length < 250) addFx({ k: 'num', x: m.x + (Math.random() - 0.5) * 8, y: m.y - 14, vy: -34, life: 0.42, t: String(e.dmg) }); }
    else if (e.k === 'kill') { sfx.die(e.big); const m = gp(e.x, e.y, BODY[e.kind]); anim('poof', 5, 14, m.x, m.y); addFx({ k: 'dead', kind: e.kind, x: e.x, gy: e.y, face: e.f || 0, life: 0.3 }); if (e.big) { sfx.boom(true); shake(0.5); if (!RM) V.stop = 0.07; } }
    else if (e.k === 'spit') { sfx.spit(); }
    else if (e.k === 'splat') { sfx.boom(false); const m = gp(e.x, e.y, 22); for (let i = 0; i < 7; i++) { const a = Math.random() * 6.28, s = 40 + Math.random() * 80; addFx({ k: 'pix', x: m.x, y: m.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.3, size: 3, c: 'rgba(232,96,76,A)' }); } shake(0.35); }
    else if (e.k === 'hurt') { sfx.hurt(); const h = $('#hurt'); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); shake(0.45); pulse('tHp'); const m = gp(e.x, e.y, 28); for (let i = 0; i < 8; i++) { const a = Math.random() * 6.28, s = 40 + Math.random() * 90; addFx({ k: 'pix', x: m.x, y: m.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.3, size: 3, c: 'rgba(224,60,50,A)' }); } }
    else if (e.k === 'coin') { sfx.coin(); pulse('tCoins'); const m = gp(e.x, e.y, 10); for (let i = 0; i < 3; i++) addFx({ k: 'pix', x: m.x - 1, y: m.y, vx: (Math.random() - 0.5) * 40, vy: -30 - Math.random() * 20, life: 0.3, size: 2, c: 'rgba(255,210,60,A)' }); }
    else if (e.k === 'heal') { sfx.heal(); const m = gp(e.x, e.y, 0); addFx({ k: 'ring', x: m.x, y: m.y, r0: 6, r1: 30, life: 0.5, c: 'rgba(92,240,138,A)' }); }
    else if (e.k === 'windup') sfx.warn();
    else if (e.k === 'arrive') { sfx.warn(); banner('Brute incoming!', 'red'); }
    else if (e.k === 'wave') { sfx.horn(); const c = R.waveCounts(e.n); banner('Wave ' + e.n, c.brute ? 'red' : 'gold'); }
    else if (e.k === 'clear') { sfx.clear(); banner('Wave ' + e.n + ' clear! +' + e.bonus, 'gold'); pulse('tCoins'); bestNow(); clearTimeout(shopTimer); shopTimer = setTimeout(() => { if (st.phase === 'shop' && !screenEl) openShop(); }, 1500); }
    else if (e.k === 'over') { sfx.lose(); shake(0.6); bestNow(); clearTimeout(overTimer); overTimer = setTimeout(() => { if (st.over && !screenEl) openEnd(); }, 1400); }
  }
  st.ev.length = 0;
}
function updateFx(dt) {
  for (let i = V.fx.length - 1; i >= 0; i--) { const q = V.fx[i]; q.life -= dt; if (q.life <= 0) { V.fx.splice(i, 1); continue; } q.x += q.vx * dt; q.y += q.vy * dt; if (q.k === 's') { q.vx *= 0.9; q.vy *= 0.9; } }
  V.trauma = Math.max(0, V.trauma - dt * 1.8); const t = V.trauma * V.trauma * 8; V.shakeX = t ? Math.sin(V.now * 63) * t : 0; V.shakeY = t ? Math.sin(V.now * 71 + 1.3) * t : 0;
}

// ---------- loop ----------
let last = performance.now(), acc = 0; const STEP = 1 / 60;
function frame(ts) {
  const dt = Math.min(0.05, (ts - last) / 1000); last = ts; if (!paused()) V.now += dt;
  if (st.phase === 'play' && !paused()) { if (V.stop > 0) V.stop -= dt; else { acc += dt * speedMul; let n = 0; while (acc >= STEP && n < 6 && st.phase === 'play') { R.step(st, STEP, moveVec()); acc -= STEP; n++; } if (n >= 6) acc = 0; } onEvents(); }
  if (!paused()) updateFx(dt); if (!$('#ui').hidden) updateHud();
  V.titleView = !document.body.classList.contains('inmatch'); draw(g, st, V); requestAnimationFrame(frame);
}
// test/debug hooks (read-only helpers for the headless play-through)
window.__ws = { st: () => st, R, V, setSpeed: (n) => { speedMul = n; }, pickAt: pick, toScreen: (x, y, lift = 0) => ({ x: (V.tx + x * V.sd) / V.dpr, y: (V.ty + (y * R.PY - lift) * V.sd) / V.dpr }), save: () => saveData };
(async function boot() { layout(); await loadArt(); buildHud(); $('#boot').remove(); openTitle(); requestAnimationFrame(frame); })();
