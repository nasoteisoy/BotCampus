let fitViewport = () => {}; // set in buildTable; re-runs the visible-height fit
const refit = () => fitViewport();
// main.js: Wyrm & Wing screens, table, tap cards, solo computer players and online sync.
import { icon } from '../shared/icons.js';
import { createLobby } from '../lobby-kit/lobby.js';
import { newGame, apply, def, cardText, CLASS_INFO, CLASSES, classesOf, playable, canRoll, canAttack, targetsFor, fxText, needText, COST, heroBonus, findSlot, p2d6, rewards, WIN_SLAIN, REWARD_TEXT } from './rules.js';
import { decide } from './ai.js';
import { createSfx } from './sfx.js';
import { cornerMarks, badge, kindOf, TYPE_WORD } from './symbols.js';
import { openHowTo, openCardList } from './learn.js';

const DB = 'https://chummy-games-default-rtdb.firebaseio.com/dragonSlay';
const BOT_NAMES = ['Ember', 'Moss', 'Frost'];
const AUTO_PASS_MS = 25000; // online: the turn player's phone passes for a player who does not answer a challenge or dice window
const sfx = createSfx();
const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
const $ = (q, r = document) => r.querySelector(q);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let calm = localStorage.getItem('dragonSlay:calm') === '1' || matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => setTimeout(r, calm ? ms * 0.5 : ms));
const artOf = (c) => 'art/' + def(c).art + '.webp';
const pct = (x) => Math.round(x * 100) + '%';

let S = null;          // the game state shown on the board (lags behind L while animations play)
let L = null;          // newest logic state
let batches = [], pumping = false, holdRender = false, curEv = null, skipEv = false;
let ME = 0;            // my player index
let net = null;        // online: { room, id, name, seat, isHost }
let lb = null;         // lobby kit
let seenEv = 0, busy = false, pendingState = null, botTimer = 0, equip = null, rollView = null;

// ---------- small UI ----------
let toastEl, toastT;
function toast(t, ms = 2000) {
  if (!toastEl) { toastEl = el('<div class="toast" style="top:64px"></div>'); document.body.append(toastEl); }
  toastEl.textContent = t; toastEl.style.opacity = 1; clearTimeout(toastT); toastT = setTimeout(() => { toastEl.style.opacity = 0; }, ms);
}
function speak(text) { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; speechSynthesis.speak(u); } catch (e) { toast('Read aloud is not available here'); } }
function flash(color, shake = false) {
  const f = $('#flash'); f.style.background = color; f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  if (shake && !calm) { const a = $('#app'); a.classList.remove('shake'); void a.offsetWidth; a.classList.add('shake'); }
}

// Tap-card chips: the same corner symbols with their words (kind, and dragon type for heroes and leaders).
function chipsFor(c) {
  const d = def(c); let s = '<span class="chip2">' + badge(d.type) + esc(kindOf(d)) + '</span>';
  let pair = '';
  if (d.cls && (d.type === 'hero' || d.type === 'leader')) pair += '<span class="chip2">' + badge(d.cls) + esc(TYPE_WORD[d.cls]) + '</span>';
  if (d.type === 'hero') { const b = rollBonusFor(c); pair += '<span class="chip2 rollchip">' + icon('dice', 18) + d.roll + '+' + (b ? ' (+' + b + ')' : '') + ' · ' + pct(p2d6(d.roll - b)) + '</span>'; }
  if (d.type === 'monster') { const b = S && S.players[ME] ? 2 * rewards(S.players[ME], 'attack') : 0; pair += '<span class="chip2 rollchip">' + icon('dice', 18) + 'Slay ' + d.win + '+' + (b ? ' (+' + b + ')' : '') + ' · ' + pct(p2d6(d.win - b)) + '</span>'; }
  if (pair) s += '<span class="chippair">' + pair + '</span>';
  return s;
}
function closeSheet() { document.querySelectorAll('.ov').forEach((o) => o.remove()); }
// The tap card: picture, one plain sentence, for you / against you, read-aloud button, and the action buttons.
function sheet({ art, ic, marksHtml = '', chips = '', title, kind = '', line = '', good = '', bad = '', goal = '', acts = [], body = null }) {
  closeSheet(); sfx.click();
  const ov = el('<div class="ov"></div>');
  const sh = el('<div class="sheet" role="dialog"></div>');
  const pic = el(art ? '<div class="pic" style="--art:url(' + art + ')">' + marksHtml + '</div>' : '<div class="pic icon">' + icon(ic || 'info', 54) + '</div>'); sh.append(pic);
  const h = el('<h3><span>' + esc(title) + '</span><button class="speak" aria-label="Read aloud">' + icon('sound', 22) + '</button></h3>');
  sh.append(h);
  if (kind) sh.append(el('<div class="kind">' + esc(kind) + '</div>'));
  if (chips) sh.append(el('<div class="chips">' + chips + '</div>'));
  if (line) sh.append(el('<p>' + esc(line) + '</p>'));
  if (goal) sh.append(el('<p class="goal"><b>Goal:</b> ' + esc(goal) + '</p>'));
  if (good) sh.append(el('<p class="for"><b>For you:</b> ' + esc(good) + '</p>'));
  if (bad) sh.append(el('<p class="against"><b>Against you:</b> ' + esc(bad) + '</p>'));
  if (body) sh.append(typeof body === 'string' ? el(body) : body);
  const row = el('<div class="acts"></div>');
  for (const a of acts) {
    const b = el('<button class="btn ' + (a.cls || '') + '">' + icon(a.ic || 'check', 20) + esc(a.label) + (a.pv || '') + '</button>');
    b.onclick = () => { closeSheet(); a.go(); }; row.append(b);
  }
  const close = el('<button class="btn">' + icon('x', 20) + 'Close</button>'); close.onclick = closeSheet; row.append(close);
  sh.append(row); ov.append(sh); document.body.append(ov);
  h.querySelector('.speak').onclick = () => speak([title, kind, line, goal && 'Goal: ' + goal, good && 'For you: ' + good, bad && 'Against you: ' + bad].filter(Boolean).join('. '));
  ov.onclick = (e) => { if (e.target === ov) closeSheet(); };
}


// Tap card for the Card list: picture with symbols, kind and type words, one plain sentence, for / against, read-aloud.
function catalogCard(key) {
  const d = def(key), t = cardText(d);
  sheet({ art: artOf(key), marksHtml: cornerMarks(d), chips: chipsFor(key), title: d.name, line: t.line, good: d.type === 'hero' ? fxText2(d) : t.good, bad: t.bad });
}
// Start screen: add How to play and Card list under the play buttons (the lobby kit rebuilds its screen, so watch for it).
function addLearnButtons() {
  const col = document.querySelector('.screen .lk-sec:not(#lkMine)');
  if (!col || col.querySelector('#lkHow') || !col.querySelector('#lkPub')) return;
  const row = el('<div class="lk-learn"><button class="btn" id="lkHow">' + icon('help', 20) + 'How to play</button><button class="btn" id="lkList">' + icon('cards', 20) + 'Card list</button></div>');
  col.append(row);
  row.querySelector('#lkHow').onclick = () => { sfx.click(); openHowTo(); };
  row.querySelector('#lkList').onclick = () => { sfx.click(); openCardList(catalogCard); };
}
new MutationObserver(addLearnButtons).observe(document.body, { childList: true, subtree: true });

// ---------- start ----------
async function boot() {
  lb = createLobby({
    db: DB, gameKey: 'ds', title: 'Wyrm & Wing', tagline: 'Build a dragon party. Slay monsters.',
    rules: [{ icon: 'users', label: 'Build a party' }, { icon: 'sword', label: 'Slay 3 monsters' }, { icon: 'star', label: 'Or get all 7 types' }],
    icon, audio: { unlock: () => sfx.unlock(), click: () => sfx.click(), chime: () => sfx.good() }, toast,
    note: 'Unofficial fan game, not affiliated with Here to Slay / Unstable Games.',
    minPlayers: 2, maxPlayers: 4, saveKey: 'dragonSlay:save', mineKey: 'dragonSlay:mine', nameKey: 'dragonSlay:name',
  });
  const res = await lb.start();
  sfx.unlock();
  if (res.bot) {
    if (res.resume) S = res.resume;
    else { const n = await pickRivals(); S = newGame([{ name: 'You' }, ...BOT_NAMES.slice(0, n).map((name) => ({ name, bot: true }))]); }
    L = S; ME = 0; seenEv = S.evId; buildTable(); render(); saveSolo(); schedule();
  } else startOnline(res);
}
function pickRivals() {
  return new Promise((resolve) => {
    const scr = el('<div class="screen"><div class="title" style="font-size:26px">Rivals</div><div class="sub">How many computer dragons do you play against?</div><div class="pick"></div></div>');
    [1, 2, 3].forEach((n) => { const b = el('<button class="btn ' + (n === 2 ? 'primary' : '') + '">' + icon(n === 1 ? 'user' : 'users', 22) + n + ' rival' + (n > 1 ? 's' : '') + '</button>'); b.onclick = () => { sfx.click(); scr.remove(); resolve(n); }; $('.pick', scr).append(b); });
    document.body.append(scr);
  });
}
function saveSolo() { const sv = L || S; if (!net && sv) { if (sv.over) lb.clearSolo(); else lb.saveSolo(sv, { turn: Math.ceil(sv.turnNo / sv.players.length) }); } }

// ---------- online ----------
let waitEl = null;
function startOnline(res) {
  net = { room: res.room, id: res.id, name: res.name, seat: res.me, isHost: res.isHost };
  const myName = localStorage.getItem('dragonSlay:name') || 'Dragon ' + res.me.slice(1);
  res.room.patch('names', { [res.me]: myName }).catch(() => {});
  buildTable();
  waitEl = el('<div class="screen"><div class="title" style="font-size:24px">' + esc(res.name || 'Game') + '</div><div class="sub">Waiting for players</div><div class="dots"><span></span><span></span><span></span></div></div>');
  document.body.append(waitEl);
  res.room.listen(onRoom);
  setInterval(() => lb.touch(net.id, net.name, net.seat), 60000);
}
async function onRoom(m) {
  if (!m) return;
  if (!m.st) {
    const seats = m.seat ? Object.keys(m.seat).sort() : [];
    if (net.isHost && !net.creating && seats.length >= (m.meta?.max || 2)) {
      net.creating = true;
      await wait(1500); // give the last player a moment to write their name
      let names = {}; try { names = (await net.room.get('names')) || {}; } catch (e) { /* use defaults */ }
      const g = newGame(seats.map((k) => ({ seat: k, name: names[k] || 'Dragon ' + k.slice(1) }))); g.v = 1;
      net.room.put('st', { v: 1, j: JSON.stringify(g) }).catch(() => { net.creating = false; });
    }
    return;
  }
  let ns; try { ns = JSON.parse(m.st.j); } catch (e) { return; }
  if (S && ns.v <= S.v) return;
  if (waitEl) { waitEl.remove(); waitEl = null; }
  if (!S) { ME = Math.max(0, ns.players.findIndex((p) => p.seat === net.seat)); S = ns; L = ns; seenEv = ns.evId; render(); schedule(); return; }
  enqueue(ns);
}

// ---------- the game loop ----------
// r6: logic state (L) is always the newest; the board (S) is what is drawn and catches up after each animated batch.
// Animations are client-side only: incoming online states are never blocked, they are queued and played in order.
function commit(a) {
  if (busy || !L || L.over) return;
  let ns; try { ns = apply(L, a); } catch (e) { toast(e.message); return; }
  ns.v = (L.v || 0) + 1;
  if (net) net.room.put('st', { v: ns.v, j: JSON.stringify(ns) }).catch(() => toast('No connection. Try again.'));
  equip = null; enqueue(ns);
}
function enqueue(ns) {
  const evs = (ns.ev || []).filter((e) => e.id > seenEv); seenEv = Math.max(seenEv, ns.evId || 0);
  L = ns;
  batches.push({ ns, evs });
  pump();
}
async function pump() {
  if (pumping) return;
  pumping = true; busy = true; holdRender = true; clearTimeout(botTimer);
  try {
    while (batches.length) {
      const b = batches.shift();
      closeSheet();
      document.querySelectorAll('.chpanel.prompt').forEach((x) => x.remove()); // r6.1: the old "choose who to..." prompt must not stay up over the steal/destroy show
      unparkHeld(false);
      for (const e of b.evs) { curEv = e; await animate(e); skipEv = false; }
      curEv = null;
      S = b.ns; holdRender = false; render(); holdRender = batches.length > 0;
      if (!batches.length) hideBanners(); // r6.3b: the board now shows the result (often "Your turn"); no action banner may stay over it
    }
  } catch (err) { console.error(err); }
  S = L; holdRender = false;
  busy = false; pumping = false;
  // r6.3: a played card that is still held after its batch (a magic card like Wild Gust has no join/equip to carry it off)
  // flies to the discard pile, unless a challenge / dice-card decision is still open on it.
  const nk = L && L.need ? L.need.k : 'main';
  if (held && nk !== 'challenge' && nk !== 'mod') {
    busy = true;
    try { if (speed === 'instant' || motionOff()) dropHeld(); else await heldTo(rectOf($('#discardPile'))); } catch (e) { dropHeld(); }
    busy = false;
  }
  clearFx();
  render(); saveSolo();
  parkHeld();
  sweepFx();
  { const pt = $('#pill .txt'); if (pt && pt.textContent.trim() === 'Your turn' && !busy) hideBanners(); }
  schedule();
}
function schedule() {
  clearTimeout(botTimer);
  if (!S) return;
  if (S.over) { endScreen(); return; }
  const n = S.need;
  if (!net && S.players[n.p].bot) { botTimer = setTimeout(() => commit(decide(L || S, n.p)), speed === 'instant' ? 150 : 250); return; }
  if (net && n.p !== ME && S.turn === ME && (n.k === 'challenge' || n.k === 'mod')) {
    const v = S.v; botTimer = setTimeout(() => { if (S.v === v) commit({ p: n.p, t: 'pass' }); }, AUTO_PASS_MS);
  }
}
const who = (p) => (p === ME ? 'You' : S.players[p].name);

function stage(html, cls = '') { const st = $('#stage'); st.innerHTML = ''; if (html) st.append(el('<div class="' + cls + '" style="display:flex;flex-direction:column;align-items:center;gap:10px">' + html + '</div>')); return st.firstElementChild; }
const bigCard = (c, extra = '') => '<div class="cd lg fly-in ' + extra + '" style="--art:url(' + artOf(c) + ')">' + cornerMarks(def(c)) + '<i class="nm">' + esc(def(c).name) + '</i></div>';
const caption = (p, t) => '<div class="who ' + (p === ME ? 'mine' : '') + '">' + esc(t) + '</div>';
// ---------- r6: pacing + showmanship (client-side only) ----------
let speed = ['normal', 'fast', 'instant'].includes(localStorage.getItem('dragonSlay:speed')) ? localStorage.getItem('dragonSlay:speed') : 'normal';
const speedK = () => (speed === 'instant' ? 0 : speed === 'fast' ? 0.45 : 1);
const motionOff = () => calm || speed === 'instant';
let waiters = [];
// Skippable wait: a tap (fast-forward) or Instant speed resolves it at once.
function W(ms) {
  const t = ms * speedK();
  if (t <= 0 || skipEv) return Promise.resolve();
  return new Promise((res) => { const id = setTimeout(() => { waiters = waiters.filter((w) => w.id !== id); res(); }, t); waiters.push({ id, res }); });
}
function anim(node, frames, ms, opts = {}) {
  const t = ms * speedK();
  if (!node || t <= 0 || skipEv || !node.animate) return Promise.resolve();
  const a = node.animate(frames, { duration: t, easing: opts.easing || 'cubic-bezier(.25,.8,.3,1)', fill: opts.fill || 'forwards' });
  running.push(a);
  return a.finished.catch(() => {});
}
let running = [];
function fastForward() {
  skipEv = true;
  running.forEach((a) => { try { a.finish(); } catch (e) { /* already done */ } }); running = [];
  const ws = waiters; waiters = []; ws.forEach((w) => { clearTimeout(w.id); w.res(); });
}
document.addEventListener('click', (e) => {
  if (!busy || speed === 'instant') return;
  if (e.target.closest && e.target.closest('.sheet, .screen, #bMenu')) return;
  e.preventDefault(); e.stopPropagation(); fastForward();
}, true);

// r6.3: guaranteed cleanup. Every fx node gets a max lifetime; when idle, nothing but a legitimately held card may stay in #fx.
const FX_LIFE_MS = 9000;
const BANNER_LIFE_MS = 4000; // r6.3b: a banner never outlives its action by more than this once idle
function fxRootObserved() {
  let f = $('#fx'); if (!f) { f = el('<div id="fx"></div>'); document.body.append(f); }
  if (!f.__obs) {
    f.__obs = new MutationObserver((ms) => { for (const mu of ms) for (const n of mu.addedNodes) if (n.nodeType === 1) { setTimeout(() => { if (n.isConnected && !(held && n === held.node && heldKeep())) n.remove(); }, FX_LIFE_MS); if (n.classList.contains('banner')) setTimeout(() => { if (n.isConnected && !busy) n.remove(); }, BANNER_LIFE_MS); } });
    f.__obs.observe(f, { childList: true });
  }
  return f;
}
function heldKeep() { const nk = L && L.need ? L.need.k : ''; return nk === 'challenge' || nk === 'mod' || busy; }
function sweepFx() {
  if (busy) return;
  const f = $('#fx'); if (!f) return;
  if (held && !held.node.isConnected) held = null;
  const nk = L && L.need ? L.need.k : '';
  if (held && nk !== 'challenge' && nk !== 'mod') dropHeld();
  [...f.children].forEach((c) => { if (!(held && c === held.node)) c.remove(); });
  const pt = $('#pill .txt'); if (pt && pt.textContent.trim() === 'Your turn') hideBanners();
}
setInterval(() => { if (!busy && $('#fx') && $('#fx').children.length) sweepFx(); }, 1200);
const fxRoot = () => { let f = $('#fx'); if (!f) { f = el('<div id="fx"></div>'); document.body.append(f); } return f; };
function clearFx() { const f = $('#fx'); if (held && !held.node.isConnected) held = null; if (f) [...f.children].forEach((c) => { if (!(held && c === held.node)) c.remove(); }); document.querySelectorAll('.spot').forEach((n) => n.classList.remove('spot')); running = []; }
const rectOf = (n) => (n ? n.getBoundingClientRect() : null);
const centerOf = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
function playerRow(p) { return p === ME ? $('#mine') : document.querySelector('#foes .foe[data-player="' + p + '"]'); }
function handSpot(p) {
  if (p === ME) { const c = document.querySelector('#hand .cd'); return rectOf(c) || rectOf($('#hand')); }
  return rectOf(document.querySelector('#foes .backs[data-player="' + p + '"]')) || rectOf(playerRow(p));
}
function partySpot(p) {
  const row = playerRow(p); const party = row && row.querySelector('.party');
  if (party) { const cards = party.querySelectorAll('.cd'); if (cards.length) return rectOf(cards[cards.length - 1]); }
  return rectOf(row && (party || row));
}
function cardSpot(uid) { return rectOf(document.querySelector('#app [data-uid="' + CSS.escape(uid) + '"]')); }
// r6.2: center of the open table between the rival rows and my party, so the steal/destroy show does not sit on the monsters.
// r6.2: shrink the show card if neither open band (above / below the monsters) fits the full size.
function showBands() {
  const mons = [...document.querySelectorAll('#mid .mons .cd')].map(rectOf).filter(Boolean);
  const mr = rectOf($('#mid .mons'));
  const monTop = mons.length ? Math.min(...mons.map((r) => r.top)) : (mr ? mr.top : innerHeight * 0.45);
  const monBot = mons.length ? Math.max(...mons.map((r) => r.bottom)) : (mr ? mr.bottom : innerHeight * 0.6);
  const topBar = rectOf(document.querySelector('.top'));
  let top = topBar ? topBar.bottom + 6 : 56;
  if (innerHeight >= innerWidth || innerWidth < 700) for (const f of [...document.querySelectorAll('#foes .foe')].map(rectOf).filter(Boolean)) if (f.bottom < monTop) top = Math.max(top, f.bottom + 6);
  // landscape: rival rows are on the left, so the open band starts under the top bar; only count rival content in the middle columns
  if (!(innerHeight >= innerWidth || innerWidth < 700)) {
    const cx0 = innerWidth * 0.3, cx1 = innerWidth * 0.7;
    for (const c of [...document.querySelectorAll('#foes .cd')].map(rectOf).filter(Boolean)) if (c.bottom < monTop && c.right > cx0 && c.left < cx1) top = Math.max(top, c.bottom + 6);
  }
  const mine = rectOf($('#mine'));
  const bot = mine && mine.top > monBot ? mine.top - 6 : innerHeight - 160;
  return { top, bot, monTop, monBot };
}
function showFitW() {
  const b = showBands(); const gap = Math.max(b.monTop - b.top, b.bot - b.monBot) - 8;
  return Math.round(Math.max(64, Math.min(showW(), gap * 3 / 4 / 1.12)));
}
function showCenter() {
  const h = showFitW() * 4 / 3;
  const mons = [...document.querySelectorAll('#mid .mons .cd')].map(rectOf).filter(Boolean);
  const piles = [...document.querySelectorAll('#mid .piles .cd, #mid .piles .pile')].map(rectOf).filter(Boolean);
  const mr = rectOf($('#mid .mons'));
  const monTop = mons.length ? Math.min(...mons.map((r) => r.top)) : (mr ? mr.top : innerHeight * 0.45);
  const monBot = mons.length ? Math.max(...mons.map((r) => r.bottom)) : (mr ? mr.bottom : innerHeight * 0.6);
  // top of the open area: lowest rival card/row that sits in the upper part of the screen, else the top bar
  const topBar = rectOf(document.querySelector('.top'));
  let top = topBar ? topBar.bottom + 6 : 56;
  const foes = [...document.querySelectorAll('#foes .foe')].map(rectOf).filter(Boolean);
  if (innerHeight >= innerWidth || innerWidth < 700) { for (const f of foes) if (f.bottom < monTop) top = Math.max(top, f.bottom + 6); }
  const mine = rectOf($('#mine'));
  const bot = mine && mine.top > monBot ? mine.top - 6 : innerHeight - 160;
  let y;
  if (monTop - top >= h + 4) y = (top + monTop) / 2;            // open band above the monsters
  else if (bot - monBot >= h + 4) y = (monBot + bot) / 2;       // open band below the monsters
  else y = (top + bot) / 2;                                     // tight (landscape): center, card covers monsters
  y = Math.max(h / 2 + 4, Math.min(innerHeight - h / 2 - 4, y));
  return { x: innerWidth / 2, y };
}
function stageCenter() {
  const m = rectOf($('#mid')) || { left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 };
  return centerOf(m);
}
function showW() { return Math.round(Math.min(200, Math.max(130, Math.min(innerWidth, innerHeight) * 0.42))); }
function bigW() { return innerWidth > 700 && innerHeight < 500 ? 120 : Math.min(190, innerWidth * 0.46); }
// A card clone used for flights: art, name, kind + type corner badges.
function flyCard(c, w) {
  const d = def(c);
  const n = el('<div class="cd lg flyc" style="--art:url(' + artOf(c) + ')"><i class="nm">' + esc(d.name) + '</i></div>');
  n.insertAdjacentHTML('afterbegin', cornerMarks(d));
  n.style.width = w + 'px'; n.style.height = (w * 4 / 3) + 'px';
  fxRootObserved().append(n); return n;
}
function place(n, cx, cy, s = 1, rot = 0) { n.style.left = cx + 'px'; n.style.top = cy + 'px'; n.style.transform = 'translate(-50%,-50%) scale(' + s + ') rotate(' + rot + 'deg)'; }
const tf = (dx, dy, s = 1, rot = 0) => 'translate(calc(-50% + ' + dx + 'px), calc(-50% + ' + dy + 'px)) scale(' + s + ') rotate(' + rot + 'deg)';

// Spotlight the acting player: glow on their row + a name banner.
let spotP = null;
async function spotlight(p, verb) {
  if (p === undefined || p === null || p < 0) return;
  if (spotP !== p || verb) {
    document.querySelectorAll('.spot').forEach((n) => n.classList.remove('spot'));
    const row = playerRow(p); if (row) row.classList.add('spot');
    const fx = fxRootObserved(); fx.querySelectorAll('.banner').forEach((b) => b.remove());
    const b = el('<div class="banner ' + (p === ME ? 'mine' : '') + '"><span>' + esc(bannerText(p, verb)) + '</span></div>');
    fx.append(b);
    sfx.whoosh && sfx.whoosh();
    await anim(b, [{ opacity: 0, transform: 'translate(-50%,-14px) scale(.9)' }, { opacity: 1, transform: 'translate(-50%,0) scale(1)' }], 220, { easing: 'cubic-bezier(.2,1.4,.4,1)' });
    await W(spotP === p ? 250 : 500);
  }
  spotP = p;
}
// r6.3b: remove action banners ("You play...", "Ember draws...") and the row glow.
function hideBanners() { const f = $('#fx'); if (f) f.querySelectorAll('.banner').forEach((b) => b.remove()); document.querySelectorAll('.spot').forEach((n) => n.classList.remove('spot')); spotP = null; }
function clearBanner() { const f = $('#fx'); if (f) f.querySelectorAll('.banner').forEach((b) => b.remove()); document.querySelectorAll('.spot').forEach((n) => n.classList.remove('spot')); spotP = null; }

function burst(cx, cy, color = '#f2c230', n = 14, dist = 70) {
  if (motionOff()) return;
  const fx = fxRootObserved();
  for (let i = 0; i < n; i++) {
    const s = el('<i class="spark" style="background:' + color + '"></i>'); s.style.left = cx + 'px'; s.style.top = cy + 'px'; fx.append(s);
    const a = (Math.PI * 2 * i) / n + Math.random() * 0.4, d = dist * (0.6 + Math.random() * 0.6);
    anim(s, [{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: 'translate(calc(-50% + ' + Math.cos(a) * d + 'px), calc(-50% + ' + Math.sin(a) * d + 'px)) scale(.2)', opacity: 0 }], 650 + Math.random() * 250, { easing: 'cubic-bezier(.1,.7,.3,1)' }).then(() => s.remove());
  }
}
function trail(from, to, color = '#f2c230') {
  if (motionOff()) return;
  const fx = fxRootObserved(); const steps = 7;
  for (let i = 1; i <= steps; i++) {
    const k = i / (steps + 1); const x = from.x + (to.x - from.x) * k, y = from.y + (to.y - from.y) * k - Math.sin(k * Math.PI) * 40;
    const s = el('<i class="spark trail" style="background:' + color + '"></i>'); s.style.left = x + 'px'; s.style.top = y + 'px'; fx.append(s);
    anim(s, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.4)' }, { opacity: .9, transform: 'translate(-50%,-50%) scale(1)', offset: .3 }, { opacity: 0, transform: 'translate(-50%,-50%) scale(.3)' }], 700, {}).then(() => s.remove());
  }
}
function clearStamps() { document.querySelectorAll('#fx .stamp').forEach((s) => s.remove()); }
function stamp(text, tone, cx, cy) {
  const s = el('<div class="stamp ' + tone + '">' + esc(text) + '</div>'); fxRootObserved().append(s); s.style.left = cx + 'px'; s.style.top = cy + 'px';
  anim(s, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(1.6) rotate(-14deg)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(.92) rotate(-8deg)', offset: .6 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1) rotate(-8deg)' }], 320, { easing: 'ease-out' });
  return s;
}

// Card played: fly from the player's hand to the center at large size, hold, then (later, on join/equip/effect) fly on.
let held = null; // { c, node }
async function playShow(e) {
  const src = handSpot(e.p), ctr = stageCenter(), w = bigW();
  const from = src ? centerOf(src) : { x: ctr.x, y: innerHeight + 80 };
  const n = flyCard(e.c, w);
  place(n, from.x, from.y, src ? Math.max(0.3, src.width / w) : 0.4, e.p === ME ? 0 : -10);
  sfx.card();
  const dx = ctr.x - from.x, dy = ctr.y - from.y, s0 = src ? Math.max(0.3, src.width / w) : 0.4;
  await anim(n, [{ transform: n.style.transform }, { transform: tf(dx * .7, dy * .7, 1.06, 0), offset: .7 }, { transform: tf(dx, dy, 1, 0) }], 480, { easing: 'cubic-bezier(.2,.9,.3,1.1)' });
  n.getAnimations().forEach((a) => a.cancel());
  place(n, ctr.x, ctr.y, 1, 0);
  held = { c: e.c, node: n };
  await W(800);
}
async function heldTo(destRect, opts = {}) {
  if (!held) return;
  const n = held.node, c0 = centerOf(n.getBoundingClientRect()); const to = destRect ? centerOf(destRect) : { x: c0.x, y: c0.y + 200 };
  const s = destRect ? Math.max(0.25, destRect.width / bigW()) : 0.3;
  trail(c0, to, opts.color || '#f2c230');
  sfx.card();
  await anim(n, [{ transform: tf(0, 0, 1, 0) }, { transform: tf(to.x - c0.x, to.y - c0.y, s, opts.rot || 0), opacity: opts.fade === false ? 1 : 0.2 }], 520, { easing: 'cubic-bezier(.4,0,.3,1)' });
  n.remove(); held = null;
}
function dropHeld() { if (held) { held.node.remove(); held = null; } }
// r6.1: while a decision panel is up (Challenge?, pick a target, discard...), shrink the held played card
// and park it on the panel's thumbnail so the hand and the buttons stay visible and tappable.
let parked = null; // { dx, dy, s }
function parkHeld() {
  if (!held) { parked = null; return; }
  const n = held.node;
  const thumb = document.querySelector('.chpanel .chcard') || document.querySelector('.chpanel');
  if (!thumb) { unparkHeld(false); return; }
  const tr = thumb.getBoundingClientRect(); if (!tr.width) return;
  n.getAnimations().forEach((a) => a.cancel());
  const base = n.getBoundingClientRect(); // undo current parked transform to get base center
  let cx = base.left + base.width / 2, cy = base.top + base.height / 2;
  if (parked) { cx -= parked.dx; cy -= parked.dy; }
  const t = centerOf(tr), s = Math.max(0.2, tr.width / bigW());
  parked = { dx: t.x - cx, dy: t.y - cy, s };
  n.style.transform = tf(parked.dx, parked.dy, s, 0);
  n.style.opacity = '0';
}
function unparkHeld(animateBack = true) {
  if (!held || !parked) { parked = null; return; }
  const n = held.node, p = parked; parked = null;
  n.style.opacity = '';
  n.style.transform = tf(0, 0, 1, 0);
}

// Dice: tumble ~0.8 s, settle, show modifiers, stamp SUCCESS / FAIL.
function rollLine(r) {
  const dice = r.d[0] + r.d[1]; const parts = [String(dice)];
  if (r.bonus) parts.push((r.bonus > 0 ? '+' : '') + r.bonus);
  (r.mods || []).forEach((m) => parts.push((m.v > 0 ? '+' : '') + m.v));
  const total = dice + (r.bonus || 0) + (r.mods || []).reduce((a, m) => a + m.v, 0);
  return parts.length > 1 ? parts.join(' ') + ' = ' + total : 'Total ' + total;
}
async function tumbleDice(ms = 800, root = null) {
  const dice = [...(root || $('#stage')).querySelectorAll('.die')];
  const t = ms * speedK(); if (t <= 0 || skipEv || motionOff()) return;
  const end = performance.now() + t;
  while (performance.now() < end && !skipEv) {
    dice.forEach((d) => { const v = 1 + Math.floor(Math.random() * 6); d.querySelectorAll('i').forEach((p, k) => { p.style.visibility = pips[v].includes(k) ? 'visible' : 'hidden'; }); });
    sfx.tick && sfx.tick();
    await W(80);
  }
}
async function rollShow(e) {
  rollView = { kind: e.c.startsWith('m_') ? 'attack' : 'hero', p: e.p, c: e.c, d: e.d, bonus: e.bonus, need: e.need, mods: [], uid: e.c };
  sfx.dice();
  stage(rollHtml(rollView).replace(/die land/g, 'die tumble'));
  const box = $('#stage .rollbox'); if (box && !motionOff()) anim(box, [{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'scale(1)' }], 220);
  await tumbleDice(800);
  stage(rollHtml(rollView));
  const sum = $('#stage .rollbox .sum'); if (sum) sum.insertAdjacentHTML('afterbegin', '<span class="calc">' + esc(rollLine(rollView)) + '</span>');
  const hasParts = /[+\-]/.test(rollLine(rollView).split('=')[0]);
  sum.querySelectorAll(':scope > span').forEach((x) => { if (/^Total/.test(x.textContent) || (hasParts && /^Bonus/.test(x.textContent))) x.style.display = 'none'; });
  hookRoll();
  await W(500);
}
function hookRoll() { const sp = $('#stage .rspeak'); if (sp) sp.onclick = (ev) => { ev.stopPropagation(); speak(rollSay(rollView)); }; }
async function modShow(e) {
  if (!rollView) return;
  rollView.mods.push({ p: e.p, v: e.v });
  stage(rollHtml(rollView));
  const sum = $('#stage .rollbox .sum'); if (sum) sum.insertAdjacentHTML('afterbegin', '<span class="calc pop">' + esc(rollLine(rollView)) + '</span>');
  const hasParts = /[+\-]/.test(rollLine(rollView).split('=')[0]);
  sum.querySelectorAll(':scope > span').forEach((x) => { if (/^Total/.test(x.textContent) || (hasParts && /^Bonus/.test(x.textContent))) x.style.display = 'none'; });
  hookRoll(); sfx.click();
  await W(700);
}
async function resultShow(e) {
  if (rollView) {
    rollView.total = e.total; stage(rollHtml(rollView, e.ok ? 'win' : 'miss'));
    const sum = $('#stage .rollbox .sum'); if (sum) sum.insertAdjacentHTML('afterbegin', '<span class="calc">' + esc(rollLine(rollView)) + '</span>');
  const hasParts = /[+\-]/.test(rollLine(rollView).split('=')[0]);
  sum.querySelectorAll(':scope > span').forEach((x) => { if (/^Total/.test(x.textContent) || (hasParts && /^Bonus/.test(x.textContent))) x.style.display = 'none'; });
    hookRoll();
  }
  const box = rectOf($('#stage .rollbox')); const c = box ? { x: box.left + box.width / 2, y: box.top + box.height * 0.5 } : stageCenter();
  const mons = rectOf($('#mid .mons'));
  if (mons && mons.height > 20) c.y = mons.top + mons.height * 0.5;
  if (innerWidth > innerHeight && box) { c.x = box.left + box.width / 2; c.y = box.top + box.height / 2; }
  if (e.t === 'slay') {
    stamp('SLAIN!', 'gold', c.x, c.y); sfx.good();
    await W(700);
    stage(''); rollView = null; clearStamps();
    await slayShow(e);
    return;
  }
  if (e.ok) { stamp('SUCCESS', 'good', c.x, c.y); sfx.good(); burst(c.x, c.y, '#5cf08a', 12, 60); }
  else { stamp(e.t === 'hurt' ? 'FAIL' : 'FAIL', 'bad', c.x, c.y); sfx.bad(); if (e.t === 'hurt') { flash('#ff3b3b', true); hitStop(90); } }
  await W(e.t === 'hurt' ? 1000 : 900);
  stage(''); rollView = null; clearStamps();
}
function hitStop(ms) {
  if (motionOff()) return;
  document.body.classList.add('hitstop'); setTimeout(() => document.body.classList.remove('hitstop'), ms);
}
async function slayShow(e) {
  const mon = document.querySelector('#mid .mons [data-uid="' + CSS.escape(e.c) + '"]');
  const mr = rectOf(mon);
  if (mon && !motionOff()) { mon.classList.add('monshake'); }
  hitStop(110); flash('#ff3b3b', true); sfx.slay();
  await W(450);
  const rack = document.querySelector('.trophies[data-player="' + e.p + '"]');
  const slot = rack && (rack.querySelector('.tslot.empty') || rack.querySelector('.tslot:last-child'));
  if (mr) {
    const n = flyCard(e.c, mr.width); const c0 = centerOf(mr); place(n, c0.x, c0.y, 1, 0);
    if (mon) mon.style.visibility = 'hidden';
    const to = slot ? centerOf(rectOf(slot)) : partySpot(e.p) ? centerOf(partySpot(e.p)) : c0;
    burst(c0.x, c0.y, '#f2c230', 16, 80);
    await anim(n, [{ transform: tf(0, 0, 1, 0) }, { transform: tf((to.x - c0.x) * .5, (to.y - c0.y) * .5 - 50, 1.15, 10), offset: .5 }, { transform: tf(to.x - c0.x, to.y - c0.y, Math.max(.2, (slot ? rectOf(slot).width : 30) / mr.width), 0) }], 650, { easing: 'cubic-bezier(.3,.6,.3,1)' });
    burst(to.x, to.y, '#f2c230', 18, 60);
    n.remove();
  }
  await W(350);
}
// Steal / destroy / lose a dragon / discard: card moves with a trail, destroyed cards crumble or burn.
async function moveShow(e) {
  const from = cardSpot(e.c);
  if (!from) { await captionShow(e); return; }
  const c0 = centerOf(from);
  // r6.2: steal and destroy are built at the big show size (so the full name is drawn) and shown centered.
  const show = e.t === 'steal' || e.t === 'destroy';
  const bw = show ? showFitW() : from.width;
  const n = flyCard(e.c, bw); if (show) { n.classList.add('show'); n.style.setProperty('--bw', bw + 'px'); } const s0 = from.width / bw; place(n, c0.x, c0.y, s0, 0);
  const src = document.querySelector('#app [data-uid="' + CSS.escape(e.c) + '"]'); if (src) src.style.visibility = 'hidden';
  const ctr = showCenter();
  if (e.t === 'destroy') {
    sfx.burn && sfx.burn(); flash('#ff3b3b', false);
    n.classList.add('burn');
    await anim(n, [{ transform: tf(0, 0, s0, 0) }, { transform: tf(ctr.x - c0.x, ctr.y - c0.y, 1, -4) }], 320, { easing: 'cubic-bezier(.2,.8,.3,1)' });
    n.getAnimations().forEach((a) => a.cancel());
    place(n, ctr.x, ctr.y, 1, -4);
    burst(ctr.x, ctr.y, '#ff5a3c', 16, 90);
    await anim(n, [{ transform: tf(0, 0, 1, -4), filter: 'brightness(1)' }, { transform: tf(0, -6, 1.05, -7), filter: 'brightness(1.6) sepia(1) hue-rotate(-30deg)', offset: .35 }, { transform: tf(0, 30, .7, 6), filter: 'brightness(.2) sepia(1)', opacity: 0 }], 900);
    n.remove(); await W(200); return;
  }
  let dest = null, color = '#f2c230';
  if (e.t === 'steal') dest = partySpot(e.p);
  else if (e.t === 'stealHand') dest = handSpot(e.p);
  else if (e.t === 'dig') dest = handSpot(e.p);
  else dest = rectOf($('#discardPile'));
  const to = dest ? centerOf(dest) : { x: c0.x, y: c0.y - 120 };
  if (e.t === 'steal') {
    trail(c0, ctr, color); sfx.card();
    await anim(n, [{ transform: tf(0, 0, s0, 0) }, { transform: tf(ctr.x - c0.x, ctr.y - c0.y, 1, -4) }], 420, { easing: 'cubic-bezier(.2,.8,.3,1)' });
    n.getAnimations().forEach((a) => a.cancel());
    place(n, ctr.x, ctr.y, 1, -4);
    burst(ctr.x, ctr.y, '#f2c230', 12, 80);
    await W(650);
    const endS = dest ? Math.max(.25, dest.width / bw) : .4;
    trail(ctr, to, color);
    await anim(n, [{ transform: tf(0, 0, 1, -4) }, { transform: tf(to.x - ctr.x, to.y - ctr.y, endS, 0), opacity: 1 }], 480, { easing: 'cubic-bezier(.4,0,.3,1)' });
    n.getAnimations().forEach((a) => a.cancel());
    await anim(n, [{ opacity: 1 }, { opacity: 0 }], 160);
    n.remove(); await W(150); return;
  }
  trail(c0, to, color); sfx.card();
  await anim(n, [{ transform: tf(0, 0, 1, 0) }, { transform: tf((to.x - c0.x) * .5, (to.y - c0.y) * .5 - 40, 1.25, -6), offset: .5 }, { transform: tf(to.x - c0.x, to.y - c0.y, dest ? Math.max(.3, dest.width / from.width) : .5, 0), opacity: 1 }], 800, { easing: 'cubic-bezier(.3,.6,.3,1)' });
  n.getAnimations().forEach((a) => a.cancel());
  await anim(n, [{ opacity: 1 }, { opacity: 0 }], 160, { easing: 'cubic-bezier(.3,.6,.3,1)' });
  n.remove(); await W(150);
}
async function captionShow(e) {
  if (!e.txt) return;
  const b = el('<div class="banner small ' + (e.p === ME ? 'mine' : '') + '"><span>' + esc(e.txt) + '</span></div>'); fxRootObserved().append(b);
  await anim(b, [{ opacity: 0, transform: 'translate(-50%,10px)' }, { opacity: 1, transform: 'translate(-50%,0)' }], 200);
  await W(700); b.remove();
}
// r6.3: draws fly one card at a time from the Draw pile to the hand (rival draws: to the rival's card backs), ~520 ms each with a short stagger and a flip/scale pop.
function drawCount(e) {
  if (e.n) return e.n;
  const t = e.txt || '';
  let mm = t.match(/draws (\d+)/); if (mm) return +mm[1];
  if (/draws a card/.test(t)) return 1;
  return 1;
}
async function drawShow(e) {
  const deck = rectOf($('#deckPile'));
  const to = handSpot(e.p);
  if (!deck || !to) { await captionShow(e); return; }
  const a = centerOf(deck), b = centerOf(to);
  const count = Math.max(1, Math.min(6, drawCount(e)));
  const mine = e.p === ME;
  for (let i = 0; i < count; i++) {
    if (skipEv) break;
    const n = el('<div class="cd md back flyc drawfly"></div>'); fxRootObserved().append(n);
    n.style.width = '58px'; n.style.height = '78px'; place(n, a.x, a.y, 0.9, 0);
    sfx.card();
    const jx = (i - (count - 1) / 2) * 6;
    await anim(n, [
      { transform: tf(0, 0, 0.9, 0) + ' rotateY(0deg)', opacity: 1 },
      { transform: tf((b.x - a.x) * .45 + jx, (b.y - a.y) * .45 - 70, 1.35, mine ? 8 : -8) + ' rotateY(180deg)', offset: .5 },
      { transform: tf(b.x - a.x + jx, b.y - a.y, mine ? 1.05 : 0.8, 0) + ' rotateY(360deg)', opacity: 1 },
    ], 470, { easing: 'cubic-bezier(.3,.7,.3,1)' });
    await anim(n, [{ transform: tf(b.x - a.x + jx, b.y - a.y, mine ? 1.05 : 0.8, 0), opacity: 1 }, { transform: tf(b.x - a.x + jx, b.y - a.y, mine ? 1.2 : 0.9, 0), opacity: 0 }], 90);
    n.remove();
    if (i < count - 1) await W(110);
  }
}
async function arcShow(e) {
  // discards / digs: quick arcs; draws: one card at a time (r6.3)
  if (e.t === 'draw') return drawShow(e);
  const deck = rectOf($('#deckPile')), disc = rectOf($('#discardPile'));
  let from, to, face = null;
  if (e.t === 'dig') { from = disc; to = handSpot(e.p); }
  else { from = handSpot(e.p); to = disc; face = e.c || null; }
  if (!from || !to) { await captionShow(e); return; }
  const a = centerOf(from), b = centerOf(to);
  const n = face ? flyCard(face, 60) : el('<div class="cd md back flyc"></div>'); if (!face) fxRootObserved().append(n);
  n.style.width = '54px'; n.style.height = '72px'; place(n, a.x, a.y, 1, 0);
  sfx.card();
  await anim(n, [{ transform: tf(0, 0, 1, 0) }, { transform: tf((b.x - a.x) * .5, (b.y - a.y) * .5 - 60, 1.1, 12), offset: .5 }, { transform: tf(b.x - a.x, b.y - a.y, .8, 0), opacity: .4 }], 520);
  n.remove();
}
async function challengeShow(e) {
  const fx = fxRootObserved();
  const box = el('<div class="clash"><div class="side a"><b>' + esc(who(e.p)) + '</b><div class="dice">' + dieHtml(1, 'tumble') + dieHtml(1, 'tumble') + '</div><strong class="tot">?</strong><em>Challenge</em></div>' +
    '<div class="vs">VS</div><div class="side b"><b>' + esc(who(e.vs)) + '</b><div class="dice">' + dieHtml(1, 'tumble') + dieHtml(1, 'tumble') + '</div><strong class="tot">?</strong><em>' + esc(def(e.c).name) + '</em></div></div>');
  fx.append(box);
  sfx.clash && sfx.clash();
  await anim(box, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.6)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }], 240, { easing: 'cubic-bezier(.2,1.4,.4,1)' });
  await tumbleDice(800, box);
  const [sa, sb] = box.querySelectorAll('.side');
  const setDice = (side, total) => { const v = Math.max(2, Math.min(12, total)); const d1 = Math.max(1, Math.min(6, Math.round(v / 2))), d2 = v - d1; const ds = side.querySelectorAll('.die'); [d1, d2].forEach((v2, i) => { ds[i].classList.remove('tumble'); ds[i].querySelectorAll('i').forEach((p, k) => { p.style.visibility = pips[v2].includes(k) ? 'visible' : 'hidden'; }); }); side.querySelector('.tot').textContent = total; };
  setDice(sa, e.a); setDice(sb, e.b);
  const winA = e.won;
  sa.classList.add(winA ? 'winner' : 'loser'); sb.classList.add(winA ? 'loser' : 'winner');
  const txt = e.won ? 'Card stopped!' : 'Card still works';
  const st = el('<div class="clashres ' + (e.won ? 'stop' : 'go') + '">' + txt + '</div>'); box.append(st);
  if (e.won) sfx.bad(); else sfx.good();
  await W(1200);
  box.remove();
}
async function winShow(e) {
  const fx = fxRootObserved(); clearStamps();
  const you = e.p === ME; const name = you ? 'You win!' : S.players[e.p].name + ' wins!';
  const b = el('<div class="celebrate"><div class="ctitle">' + esc(name) + '</div></div>'); fx.append(b);
  sfx.win();
  const c = centerOf(b.getBoundingClientRect());
  for (let k = 0; k < 4; k++) { burst(innerWidth * (0.2 + 0.2 * k), innerHeight * (0.3 + (k % 2) * 0.2), k % 2 ? '#f2c230' : '#5cf08a', 18, 120); await W(180); }
  await anim(b, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.4)' }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1.1)', offset: .7 }, { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' }], 500, { easing: 'cubic-bezier(.2,1.4,.4,1)' });
  await W(1600);
  b.remove();
}


// Banner text for the acting player.
function bannerText(p, verb) {
  const mine = p === ME, name = mine ? 'You' : S.players[p].name;
  if (verb === 'turn') return mine ? 'Your turn' : name + "'s turn";
  const v = { play: ['play', 'plays'], roll: ['roll', 'rolls'], challenge: ['challenge', 'challenges'], mod: ['play a dice card', 'plays a dice card'], draw: ['draw', 'draws'], discard: ['discard', 'discards'] }[verb];
  if (!v) return name;
  return name + ' ' + v[mine ? 0 : 1] + '\u2026';
}
async function animate(e) {
  if (speed === 'instant') { stage(''); if (held && e.t !== 'play' && e.t !== 'challenge') dropHeld(); return; }
  const verb = { play: 'play', roll: 'roll', challenge: 'challenge', mod: 'mod', draw: 'draw', discard: 'discard' }[e.t];
  if (verb) await spotlight(e.p, verb);
  switch (e.t) {
    case 'turn': if (held) await heldTo(rectOf($('#discardPile'))); clearBanner(); if (e.p === ME) sfx.turn(); await spotlight(e.p, 'turn'); await W(450); break;
    case 'play': if (held) await heldTo(rectOf($('#discardPile'))); await playShow(e); break;
    case 'join': if (held && held.c === e.c) await heldTo(partySpot(e.p), { fade: false }); else await captionShow(e); await W(250); break;
    case 'equip': if (held && held.c === e.c) await heldTo(partySpot(e.p), { fade: false }); else await captionShow(e); break;
    case 'roll': if (held && e.c !== held.c) await heldTo(rectOf($('#discardPile'))); await rollShow(e); break;
    case 'mod': await modShow(e); break;
    case 'rollEnd': case 'slay': case 'hurt': await resultShow(e); break;
    case 'challenge': await challengeShow(e); break;
    case 'destroy': case 'steal': await moveShow(e); break;
    case 'stealHand': case 'othersDiscard': await captionShow(e); break;
    case 'draw': case 'discard': case 'dig': await arcShow(e); break;
    case 'win': clearBanner(); await winShow(e); break;
    default: await captionShow(e);
  }
}
const pips = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const dieHtml = (v, cls) => '<div class="die ' + cls + '">' + Array.from({ length: 9 }, (_, i) => '<i style="visibility:' + (pips[v].includes(i) ? 'visible' : 'hidden') + '"></i>').join('') + '</div>';
function rollHtml(r, state = '') {
  const modsSum = r.mods.reduce((a, m) => a + m.v, 0), total = r.total ?? r.d[0] + r.d[1] + r.bonus + modsSum;
  const needTxt = r.kind === 'attack' ? 'Slay ' + r.need + '+' : 'Need ' + r.need + '+';
  return '<div class="rollbox ' + state + '"><div class="who ' + (r.p === ME ? 'mine' : '') + '">' + esc(who(r.p) + (r.kind === 'attack' ? ' vs ' : ' · ') + def(r.c).name) + '</div><div class="row1"><div class="cd card" style="--art:url(' + artOf(r.c) + ')">' + cornerMarks(def(r.c)) + '</div><div class="dice">' + dieHtml(r.d[0], 'land') + dieHtml(r.d[1], 'land') + '</div></div>' +
    '<div class="sum">' + (r.bonus ? '<span>Bonus +' + r.bonus + '</span>' : '') + '<span>Total <b>' + total + '</b></span><span class="need">' + needTxt + '</span></div>' +
    (() => { const e = rollEffect(r); return '<div class="fxline ' + e.tone + '">' + esc(e.txt) + '</div>'; })() +
    '<button class="speak rspeak" aria-label="Read aloud">' + icon('sound', 18) + '</button>' +
    (r.mods.length ? '<div class="mods">' + r.mods.map((m) => '<span class="' + (m.v > 0 ? 'plus' : 'minus') + '">' + esc(who(m.p)) + ' ' + (m.v > 0 ? '+' : '') + m.v + '</span>').join('') + '</div>' : '') + '</div>';
}
// Dice-card preview: what the total becomes and whether the roll then works.
function rollNow(r) { return r.d[0] + r.d[1] + r.bonus + r.mods.reduce((a, m) => a + m.v, 0); }
function rollSay(r) {
  const modsSum = r.mods.reduce((a, m) => a + m.v, 0), total = r.total ?? r.d[0] + r.d[1] + r.bonus + modsSum;
  return who(r.p) + ' rolls ' + r.d[0] + ' and ' + r.d[1] + '. Total ' + total + '. Needs ' + r.need + '. ' + rollEffect(r).txt;
}
function modPreview(v) {
  const r = S.roll; if (!r || r.kind === 'challenge') return null;
  const t = rollNow(r) + v, ok = t >= r.need;
  let txt = 'Total ' + rollNow(r) + ' → ' + t + ' · ' + (r.kind === 'attack' ? (ok ? 'slays it' : (t <= r.lose ? 'hurt' : 'no slay')) : (ok ? 'works' : 'fails'));
  return { tone: ok ? 'ok' : 'no', txt };
}
// One plain line under the roll: what happens if the roll works, and who it hits. Red = hurts you, green = helps you.
function rollEffect(r) {
  const P = (k) => S.players[k].name, roller = r.p, mineR = roller === ME;
  if (r.kind === 'challenge') {
    const d = def(r.c), owner = r.from;
    const what = d.type === 'hero' ? P(owner) + "'s dragon joins their party" : P(owner) + "'s " + d.name + ' happens';
    if (owner === ME) return { tone: 'good', txt: 'If ' + P(r.p) + ' wins: stops YOUR ' + d.name + ' card. A tie stops it too.' };
    if (r.p === ME) return { tone: 'good', txt: 'If you win: you stop ' + what + '. A tie stops it too.' };
    return { tone: 'mid', txt: 'If ' + P(r.p) + ' wins: stops ' + what + '. A tie stops it too.' };
  }
  if (r.kind === 'attack') {
    const md = def(r.c), you = mineR ? 'you' : P(roller), You = mineR ? 'You' : P(roller);
    const pen = md.pen === 'discard2' ? 'throws away 2 cards' : md.pen === 'sacrifice' ? 'loses a dragon' : 'is hurt';
    return { tone: mineR ? 'good' : 'mid', txt: 'Slay ' + md.win + '+: ' + You + ' get' + (mineR ? '' : 's') + ' a trophy. ' + md.lose + ' or less: ' + you + ' ' + pen + '.' };
  }
  const fx = def(r.uid || r.c).fx, subj = mineR ? 'you' : P(roller), Subj = mineR ? 'You' : P(roller), s = mineR ? '' : 's';
  const rivals = S.players.map((_, k) => k).filter((k) => k !== roller);
  const meIsTarget = !mineR;
  const yourHand = S.players[ME] && S.players[ME].hand.length;
  switch (fx.k) {
    case 'draw': return { tone: mineR ? 'good' : 'mid', txt: 'If it works: ' + Subj + ' draw' + s + ' ' + fx.n + ' cards.' };
    case 'ap': return { tone: mineR ? 'good' : 'mid', txt: 'If it works: ' + Subj + ' get' + s + ' ' + fx.n + ' more actions.' };
    case 'dig': case 'revive': return { tone: mineR ? 'good' : 'mid', txt: 'If it works: ' + Subj + ' take' + s + ' a card back from the discard pile.' };
    case 'stealHand': {
      const n = fx.n === 1 ? 'a random card' : fx.n + ' random cards';
      if (mineR) return { tone: 'good', txt: 'If it works: you take ' + n + ' from another player.' };
      if (yourHand) return { tone: 'bad', txt: 'If it works: ' + P(roller) + ' takes ' + n + ' from a player, maybe YOUR hand.' };
      return { tone: 'mid', txt: 'If it works: ' + P(roller) + ' takes ' + n + ' from another player.' };
    }
    case 'destroy': case 'stealHero': {
      const verb = fx.k === 'destroy' ? 'destroys' : 'steals';
      if (mineR) return { tone: 'good', txt: 'If it works: you ' + (fx.k === 'destroy' ? 'destroy' : 'steal') + ' a dragon in another party.' };
      if (S.players[ME].party.length) return { tone: 'bad', txt: 'If it works: ' + P(roller) + ' ' + verb + ' a dragon in another party, maybe YOURS.' };
      return { tone: 'mid', txt: 'If it works: ' + P(roller) + ' ' + verb + ' a dragon in another party.' };
    }
    case 'othersDiscard': {
      const n = fx.n === 1 ? 'a random card' : fx.n + ' random cards';
      if (meIsTarget) return { tone: 'bad', txt: 'If it works: YOU and every other player discard ' + n + '.' };
      return { tone: 'good', txt: 'If it works: every other player discards ' + n + '.' };
    }
  }
  return { tone: 'mid', txt: 'If it works: ' + fxText(fx) };
}
async function drawRoll(tumble, state = '') {
  const r = rollView;
  if (tumble && !calm) {
    stage(rollHtml(r).replace(/die land/g, 'die tumble'));
    for (let i = 0; i < 6; i++) { await wait(90); $('#stage').querySelectorAll('.die').forEach((d) => { const v = 1 + Math.floor(Math.random() * 6); d.querySelectorAll('i').forEach((p, k) => { p.style.visibility = pips[v].includes(k) ? 'visible' : 'hidden'; }); }); }
  }
  stage(rollHtml(r, state));
  const sp = $('#stage .rspeak'); if (sp) sp.onclick = (e) => { e.stopPropagation(); speak(rollSay(r)); };
  const box = $('#stage .rollbox'); if (box) box.onclick = () => sheet({ ic: 'dice', title: 'Roll', line: 'Two dice plus bonuses and dice cards.', good: 'Reach the number to win the roll.', bad: 'Others can play dice cards to change it.' });
}

// ---------- table ----------
function buildTable() {
  if ($('#app')) return;
  document.body.append(el('<div id="app"><div class="top">' +
    '<button class="btn" id="bMenu">' + icon('menu', 20) + '<em>Menu</em></button>' +
    '<button class="pill" id="pill"><span class="txt"></span><span class="gems"></span></button>' +
    '<button class="btn" id="bGoal">' + icon('trophy', 20) + '<em>Goal</em></button>' +
    '<button class="btn" id="bLog">' + icon('book', 20) + '<em>Log</em></button></div>' +
    '<div class="zone" id="foes"></div><div class="zone" id="mid"><div class="mons"></div><div class="piles"></div></div>' +
    '<div class="zone" id="mine"><div class="party"></div></div><div id="hand"></div><div class="bar2" id="bar"></div></div>'));
  document.body.append(el('<div id="stage"></div>'), el('<div class="flash2" id="flash"></div>'));
  if (calm) document.body.classList.add('reduce');
  $('#bMenu').onclick = menuCard; $('#bGoal').onclick = goalCard; $('#bLog').onclick = logCard; $('#pill').onclick = turnCard;
  addEventListener('resize', () => S && layoutHand());
  // Track the real visible height (Android URL bar / nav bar shrink it) and compact the board when it is short.
  fitViewport = () => {
    const vv = window.visualViewport; const h = Math.round(vv ? vv.height : innerHeight);
    document.documentElement.style.setProperty('--vvh', h + 'px');
    document.body.classList.toggle('short', h < 830 && innerWidth <= 700);
    document.body.classList.toggle('xshort', h < 680 && innerWidth <= 700);
    const rivals = S ? S.players.length - 1 : 0;
    document.body.classList.toggle('many', rivals >= 4 && innerWidth <= 700);
    if (S) layoutHand();
  };
  fitViewport(); addEventListener('resize', fitViewport);
  if (window.visualViewport) { visualViewport.addEventListener('resize', fitViewport); visualViewport.addEventListener('scroll', fitViewport); }
}
const cardEl = (c, size, cls = '', label = true) => {
  const d = def(c); let nm = '';
  if (label && size !== 'sm') nm = '<i class="nm">' + esc(d.name) + (size === 'hand' ? '<small>' + esc(subLine(d)) + '</small>' : '') + '</i>';
  return el('<div class="cd ' + size + ' ' + cls + '" data-uid="' + esc(c) + '" style="--art:url(' + artOf(c) + ')">' + cornerMarks(d) + nm + '</div>');
};
function subLine(d) {
  if (d.type === 'hero') return CLASS_INFO[d.cls].name + ' ' + d.roll + '+';
  return { item: 'Gear +' + d.plus, magic: 'Magic', mod: '+' + d.plus + ' / -' + d.minus, challenge: 'Stop a card' }[d.type] || '';
}
// Which things get a ring right now: ok (green, your options), tg (red, things you are about to hurt or lose), gl (gold, monsters you can attack)
function marks() {
  const m = { hand: {}, hero: {}, mon: {}, leader: {} }; const n = S.need; if (busy || !n || n.p !== ME || S.over) return m;
  const meP = S.players[ME];
  if (equip) { meP.party.forEach((h) => { m.hero[h.c] = 'ok'; }); return m; }
  if (n.k === 'main') {
    meP.hand.forEach((c) => { m.hand[c] = playable(S, ME, c) ? 'ok' : 'dim'; });
    meP.party.forEach((h) => { if (canRoll(S, ME, h.c)) m.hero[h.c] = 'ok'; });
    S.monsters.forEach((c, i) => { if (S.ap >= COST.attack && canAttack(meP, c)) m.mon[i] = 'gl'; });
  } else if (n.k === 'mod') meP.hand.forEach((c) => { m.hand[c] = def(c).type === 'mod' ? 'ok' : 'dim'; });
  else if (n.k === 'challenge') meP.hand.forEach((c) => { m.hand[c] = def(c).type === 'challenge' ? 'ok' : 'dim'; });
  else if (n.k === 'target') for (const t of targetsFor(S, ME, n.fx)) { if (t.uid) m.hero[t.uid] = 'tg'; else m.leader[t.p] = 'tg'; }
  else if (n.k === 'discard') meP.hand.forEach((c) => { m.hand[c] = 'tg'; });
  else if (n.k === 'sacrifice') meP.party.forEach((h) => { m.hero[h.c] = 'tg'; });
  return m;
}
function heroEl(h, p, size, mk) {
  const e = cardEl(h.c, size, (mk.hero[h.c] || '') + (h.used === S.turnNo && S.turn === p ? ' used' : ''));
  if (h.items?.length) {
    const gi = h.items[h.items.length - 1];
    const g = el('<button class="gear" aria-label="Gear: ' + esc(def(gi).name) + '"></button>'); g.style.setProperty('--art2', 'url(' + artOf(gi) + ')');
    if (h.items.length > 1) g.append(el('<b class="gmore">' + h.items.length + '</b>'));
    g.onclick = (ev) => { ev.stopPropagation(); if (equip && p === ME && S.need.k === 'main' && S.need.p === ME) { const c = equip; equip = null; commit({ p: ME, t: 'play', c, on: h.c }); return; } gearCard(gi, h.c); };
    e.append(g);
  }
  e.onclick = () => { if (equip && p === ME && S.need.k === 'main' && S.need.p === ME) { const c = equip; equip = null; commit({ p: ME, t: 'play', c, on: h.c }); return; } heroCard(h.c); }; return e;
}
function render() {
  if (!S || !$('#app') || holdRender) return;
  const mk = marks(), n = S.need, order = S.players.map((_, k) => (ME + k) % S.players.length).slice(1);
  // top pill: whose turn + action gems (blue = you)
  const pill = $('#pill'), myTurn = S.turn === ME;
  pill.classList.toggle('mine', n.p === ME && !S.over);
  pill.querySelector('.txt').textContent = pillText();
  pill.querySelector('.gems').innerHTML = (myTurn ? '<em style="font-style:normal;font-size:12px;color:#cfe3ff">Actions</em>' : '') + Array.from({ length: Math.max(3, S.ap) }, (_, i) => '<i class="gem ' + (i < S.ap ? 'on' : 'used') + '"></i>').join('');
  // rivals
  const foes = $('#foes'); foes.innerHTML = '';
  for (const k of order) {
    const p = S.players[k];
    const row = el('<div class="foe ' + (S.turn === k ? 'act' : '') + '" data-player="' + k + '"></div>');
    const ld = cardEl(p.leader, 'md', mk.leader[k] || '', false); ld.onclick = () => playerCard(k); row.append(ld);
    const party = el('<div class="party"></div>'); p.party.forEach((h) => party.append(heroEl(h, k, 'sm', mk)));
    row.append(party);
    const side = el('<div class="fside"></div>');
    const backs = el('<div class="backs" data-player="' + k + '" aria-label="' + esc(p.name) + ' hand: ' + p.hand.length + '"></div>'); for (let i = 0; i < p.hand.length; i++) backs.append(el('<div class="cd back"></div>'));
    side.append(backs, trophyRack(p, k));
    backs.onclick = () => playerCard(k); row.append(side); foes.append(row);
  }
  // monsters + piles
  const mons = $('#mid .mons'); mons.innerHTML = '';
  S.monsters.forEach((c, i) => { const e = cardEl(c, 'lg', mk.mon[i] || ''); e.onclick = () => monsterCard(i); mons.append(e); });
  const piles = $('#mid .piles'); piles.innerHTML = '';
  const dk = el('<div class="cd md back" id="deckPile"><i class="nm">Draw ' + S.deck.length + '</i></div>'); dk.onclick = deckCard; piles.append(dk);
  const top = S.discard[S.discard.length - 1];
  const ds = top ? cardEl(top, 'md', '', false) : el('<div class="cd md empty"></div>'); ds.id = 'discardPile'; ds.append(el('<i class="nm">Discard ' + S.discard.length + '</i>')); ds.onclick = discardPileView; piles.append(ds);
  // my party
  const meP = S.players[ME], mine = $('#mine'); mine.dataset.player = ME; mine.classList.toggle('act', myTurn && !S.over);
  const party = mine.querySelector('.party'); party.innerHTML = '';
  const myLd = cardEl(meP.leader, 'md', mk.leader[ME] || 'you'); myLd.onclick = () => playerCard(ME); party.append(myLd);
  meP.party.forEach((h) => party.append(heroEl(h, ME, 'md', mk)));
  mine.querySelectorAll('.trophies').forEach((t) => t.remove()); mine.append(trophyRack(meP, ME));
  document.querySelectorAll('#foes .party, #mine .party').forEach(squeeze);
  layoutHand(mk); renderBar();
  if (S.roll && n.k === 'mod') { rollView = { ...S.roll, c: S.roll.uid || S.roll.m, mods: S.roll.mods.slice() }; stage(rollHtml(rollView)); }
}
// Crowded rows overlap their cards instead of scrolling, so every card (and its ring) stays on screen.

// Trophy rack: 3 slots per player, one per slain monster. Filled = sideways monster card in a gold frame; empty = faint outline.
function trophyRack(p, k) {
  const rack = el('<div class="trophies" aria-label="Slain monsters ' + p.slain.length + ' of ' + WIN_SLAIN + '"></div>');
  rack.dataset.player = k;
  for (let i = 0; i < WIN_SLAIN; i++) {
    const c = p.slain[i];
    if (!c) { rack.append(el('<div class="tslot empty"></div>')); continue; }
    const t = el('<button class="tslot full" data-uid="' + esc(c) + '" style="--art:url(' + artOf(c) + ')" aria-label="Slain: ' + esc(def(c).name) + '">' + badge('monster', 'gold') + '</button>');
    t.onclick = (e) => { e.stopPropagation(); slainCard(c, k); };
    rack.append(t);
  }
  return rack;
}
// Discard pile view: every discarded card, newest first. Works any time, also on other players' and computer turns.
function discardPileView() {
  closeSheet(); sfx.click();
  const ov = el('<div class="ov"></div>');
  const sh = el('<div class="sheet pileview" role="dialog"><h3><span>Discard pile</span><button class="speak" aria-label="Read aloud">' + icon('sound', 22) + '</button></h3>' +
    '<div class="kind">' + S.discard.length + ' card' + (S.discard.length === 1 ? '' : 's') + ' · newest first</div><div class="pv-grid"></div><div class="acts"><button class="btn">' + icon('x', 20) + 'Close</button></div></div>');
  const grid = sh.querySelector('.pv-grid');
  const list = S.discard.slice().reverse();
  if (!list.length) grid.append(el('<div class="pv-empty">Nothing here yet.</div>'));
  for (const c of list) {
    const cell = el('<button class="cl-cell"><div class="cd lg" style="--art:url(' + artOf(c) + ')">' + cornerMarks(def(c)) + '</div><b>' + esc(def(c).name) + '</b></button>');
    cell.onclick = () => { catalogCard(c); const top = document.querySelector('.ov'); if (top) document.body.insertBefore(ov, top); else document.body.append(ov); };
    grid.append(cell);
  }
  sh.querySelector('.acts .btn').onclick = closeSheet;
  sh.querySelector('.speak').onclick = () => speak('Discard pile. ' + S.discard.length + ' cards, newest first. ' + list.slice(0, 8).map((c) => def(c).name).join(', '));
  ov.append(sh); document.body.append(ov);
  ov.onclick = (e) => { if (e.target === ov) closeSheet(); };
}
function squeeze(row) {
  const kids = [...row.children]; kids.forEach((k) => { k.style.marginLeft = ''; });
  if (kids.length < 2 || row.scrollWidth <= row.clientWidth) return;
  const cw = kids[1].offsetWidth, gap = (row.clientWidth - 6 - kids[0].offsetWidth - cw) / (kids.length - 2 || 1) - cw;
  kids.slice(1).forEach((k) => { k.style.marginLeft = (gap - 3) + 'px'; });
}
function pillText() {
  const n = S.need; if (S.over) return 'Game over';
  if (equip) return 'Pick a dragon for the gear';
  if (n.p !== ME) return n.k === 'main' ? S.players[n.p].name + "'s turn" : 'Waiting for ' + S.players[n.p].name;
  return { main: 'Your turn', challenge: 'Challenge?', mod: 'Use a dice card?', free: 'Free roll?', target: 'Pick a target', discard: 'Discard ' + n.n, sacrifice: 'Lose a dragon' }[n.k] || 'Your turn';
}
function layoutHand(mk = marks()) {
  if (holdRender && mk === undefined) return;
  const hand = $('#hand'); const keepScroll = hand.scrollLeft; hand.innerHTML = ''; const cards = S.players[ME].hand; if (!cards.length) return;
  const W = hand.clientWidth || 360, probe = cardEl(cards[0], 'hand'); hand.append(probe); const cw = probe.offsetWidth || 86; probe.remove();
  const n = cards.length, gap = 6, need = n * cw + (n - 1) * gap;
  const track = el('<div class="htrack"></div>'); hand.append(track);
  if (need <= W - 8) {
    // Everything fits: a gentle fan, centered.
    const maxRot = ((n - 1) / 2) * (n > 6 ? 2 : 3) * Math.PI / 180, ch = cw * 4 / 3;
    const inset = 4 + Math.ceil((cw / 2) * (1 - Math.cos(maxRot)) + (ch / 2) * Math.sin(maxRot));
    const step = n > 1 ? Math.min(cw + 4, (W - cw - 2 * inset) / (n - 1)) : 0, total = cw + step * (n - 1), x0 = (W - total) / 2;
    track.style.width = W + 'px';
    cards.forEach((c, i) => {
      const r = mk.hand[c] || ''; const e2 = cardEl(c, 'hand', r);
      const mid = (n - 1) / 2, rot = (i - mid) * (n > 6 ? 2 : 3), lift = Math.abs(i - mid) * 2 + (r === 'ok' ? -12 : 0);
      e2.style.left = x0 + i * step + 'px'; e2.style.transform = 'translateY(' + lift + 'px) rotate(' + rot + 'deg)'; e2.style.zIndex = i;
      if (S.need.k === 'mod' && S.need.p === ME && def(c).type === 'mod') e2.classList.add('pvdice');
      e2.onclick = () => handCard(c); track.append(e2);
    });
    hand.classList.remove('scrolls'); hand.scrollLeft = 0;
  } else {
    // Too many cards: a straight row that scrolls sideways, every card full size with its name.
    track.classList.add('hrow');
    cards.forEach((c, i) => {
      const r = mk.hand[c] || ''; const e2 = cardEl(c, 'hand', r);
      if (S.need.k === 'mod' && S.need.p === ME && def(c).type === 'mod') e2.classList.add('pvdice');
      e2.onclick = () => handCard(c); track.append(e2);
    });
    hand.classList.add('scrolls'); hand.scrollLeft = keepScroll;
  }
  updateHandHint();
}
function updateHandHint() {
  const hand = $('#hand'); if (!hand) return;
  const more = hand.classList.contains('scrolls');
  hand.classList.toggle('more-r', more && hand.scrollLeft + hand.clientWidth < hand.scrollWidth - 4);
  hand.classList.toggle('more-l', more && hand.scrollLeft > 4);
}
document.addEventListener('scroll', (e) => { if (e.target && e.target.id === 'hand') updateHandHint(); }, true);
function renderBar() {
  const bar = $('#bar'); bar.innerHTML = ''; const n = S.need; if (S.over || n.p !== ME || busy) return;
  const btn = (label, ic, go, cls = '') => { const b = el('<button class="btn ' + cls + '">' + icon(ic, 20) + '<span>' + esc(label) + '</span></button>'); b.onclick = () => { sfx.click(); go(); }; bar.append(b); };
  if (equip) { btn('Cancel', 'x', () => { equip = null; render(); }); const ep = choicePrompt(); if (ep) bar.prepend(ep); return; }
  if (n.k === 'main') {
    btn('Draw', 'cards', deckCard); btn('New hand', 'shuffle', redrawCard);
    btn('End turn', 'check', endCard, S.ap === 0 || !S.players[ME].hand.some((c) => playable(S, ME, c)) ? 'primary' : '');
  } else if (n.k === 'challenge') {
    btn('Challenge', 'zap', () => commit({ p: ME, t: 'challenge' }), 'primary'); btn('Let it go', 'check', () => commit({ p: ME, t: 'pass' }));
    if (S.stack) bar.prepend(challengePanel());
  } else if (n.k === 'mod') btn('Done', 'check', () => commit({ p: ME, t: 'pass' }), 'primary');
  else if (n.k === 'free') {
    btn('Roll now (free)', 'dice', () => commit({ p: ME, t: 'roll' }), 'primary'); btn('Skip', 'x', () => commit({ p: ME, t: 'skip' }));
  }
  const pr = choicePrompt(); if (pr) bar.prepend(pr);
  // r5.1: a prompt panel in the action bar makes it taller; compact the board so the buttons stay on screen.
  const asking = !!bar.querySelector('.chpanel');
  if (asking !== document.body.classList.contains('asking')) { document.body.classList.toggle('asking', asking); refit(); }
}

// ---------- tap cards ----------
const myMain = () => S.need.k === 'main' && S.need.p === ME && !busy;
function handCard(c) {
  const d = def(c), t = cardText(d), n = S.need, acts = [];
  if (myMain() && playable(S, ME, c)) {
    if (d.type === 'item') {
      const party = S.players[ME].party;
      acts.push({ label: 'Play · 1 action', ic: 'check', cls: 'primary', go: () => { if (party.length === 1) commit({ p: ME, t: 'play', c, on: party[0].c }); else { equip = c; render(); } } });
    } else acts.push({ label: 'Play · 1 action', ic: 'check', cls: 'primary', go: () => commit({ p: ME, t: 'play', c }) });
  }
  if (n.p === ME && n.k === 'mod' && d.type === 'mod') {
    const pv = (v) => { const x = modPreview(v); return x ? '<small class="pv ' + x.tone + '">' + esc(x.txt) + '</small>' : ''; };
    acts.push({ label: '+' + d.plus + ' Add', pv: pv(d.plus), ic: 'plus', cls: 'primary', go: () => commit({ p: ME, t: 'mod', c, v: d.plus }) });
    acts.push({ label: '-' + d.minus + ' Take away', pv: pv(-d.minus), ic: 'zoomout', cls: 'danger', go: () => commit({ p: ME, t: 'mod', c, v: -d.minus }) });
  }
  if (n.p === ME && n.k === 'challenge' && d.type === 'challenge') acts.push({ label: 'Challenge', ic: 'x', cls: 'primary', go: () => commit({ p: ME, t: 'challenge' }) });
  if (n.p === ME && n.k === 'discard') acts.push({ label: 'Discard', ic: 'x', cls: 'danger', go: () => commit({ p: ME, t: 'discard', c }) });
  let kind = { hero: CLASS_INFO[d.cls]?.name + ' dragon', item: 'Gear', magic: 'Magic', mod: 'Dice card', challenge: 'Challenge card' }[d.type];
    sheet({ art: artOf(c), marksHtml: cornerMarks(d), chips: chipsFor(c), title: d.name, kind, line: t.line, good: d.type === 'hero' ? fxText2(d) : t.good, bad: t.bad, acts });
}
function heroCard(uid) {
  const f = findSlot(S, uid); if (!f) return; const d = def(uid), t = cardText(d), n = S.need, acts = []; const own = f.pi === ME;
  let line = t.line;
  const bonus = heroBonus(S, f.pi, f.slot);
  if (own && canRoll(S, ME, uid)) acts.push({ label: 'Roll · 1 action', ic: 'dice', cls: 'primary', go: () => commit({ p: ME, t: 'roll', uid }) });
  if (own && n.p === ME && n.k === 'free' && n.uid === uid) { acts.push({ label: 'Roll now (free)', ic: 'dice', cls: 'primary', go: () => commit({ p: ME, t: 'roll' }) }); acts.push({ label: 'Skip', ic: 'x', go: () => commit({ p: ME, t: 'skip' }) }); }
  if (own && equip) acts.push({ label: 'Put gear here', ic: 'check', cls: 'primary', go: () => commit({ p: ME, t: 'play', c: equip, on: uid }) });
  if (own && n.p === ME && n.k === 'sacrifice') acts.push({ label: 'Lose this one', ic: 'x', cls: 'danger', go: () => commit({ p: ME, t: 'sacrifice', uid }) });
  if (!own && n.p === ME && n.k === 'target' && targetsFor(S, ME, n.fx).some((x) => x.uid === uid)) acts.push({ label: n.fx.k === 'destroy' ? 'Destroy' : 'Steal', ic: 'zap', cls: 'danger', go: () => commit({ p: ME, t: 'target', to: f.pi, uid }) });
  const gearHtml = f.slot.items.length ? '<div class="gearlist"><em>Gear on this dragon</em>' + f.slot.items.map((g) => '<button class="gearlink" data-g="' + g + '"><span class="cd sm" style="--art:url(' + artOf(g) + ')">' + cornerMarks(def(g)) + '</span><span>' + esc(def(g).name) + '</span></button>').join('') + '</div>' : null;
  sheet({ art: artOf(uid), marksHtml: cornerMarks(d), chips: chipsFor(uid), title: d.name, kind: CLASS_INFO[d.cls].name + ' · ' + (own ? 'your party' : S.players[f.pi].name + "'s party") + (f.slot.used === S.turnNo && S.turn === f.pi ? ' · used this turn' : ''),
    line, good: own ? fxText2(d) : 'Watch out: ' + fxText2(d), bad: own ? t.bad : 'Destroy or steal it to slow ' + S.players[f.pi].name + ' down.', acts, body: gearHtml });
  document.querySelectorAll('.gearlink').forEach((b) => { b.onclick = () => gearCard(b.dataset.g, uid); });
}
// Tap card for a gear card attached to a dragon, with a link back to that dragon.
function gearCard(g, host) {
  const d = def(g), t = cardText(d), f = findSlot(S, host);
  sheet({ art: artOf(g), marksHtml: cornerMarks(d), chips: chipsFor(g), title: d.name, kind: 'Gear · on ' + def(host).name + (f && f.pi !== ME ? ' (' + S.players[f.pi].name + ')' : ''), line: t.line, good: t.good, bad: t.bad,
    acts: [{ label: 'See ' + def(host).name, ic: 'back', go: () => heroCard(host) }] });
}
const fxText2 = (d) => cardText(d).good.replace(/^Power: /, '');
// Gear bonus on a hero in play (0 for a hero still in hand or in the Card list).
function rollBonusFor(uid) { if (!S || !S.players) return 0; const f = findSlot(S, uid); return f ? heroBonus(S, f.pi, f.slot) : 0; }
function playerCard(k) {
  const p = S.players[k], ld = def(p.leader), n = S.need, acts = []; const types = classesOf(p);
  if (k !== ME && n.p === ME && n.k === 'target' && targetsFor(S, ME, n.fx).some((x) => x.p === k && !x.uid)) acts.push({ label: 'Take a card', ic: 'hand', cls: 'danger', go: () => commit({ p: ME, t: 'target', to: k }) });
  const prog = p.slain.length + ' of ' + WIN_SLAIN + ' monsters · ' + types.size + ' of ' + CLASSES.length + ' dragon types · ' + p.hand.length + ' cards in hand.';
  sheet({ art: artOf(p.leader), marksHtml: cornerMarks(ld), chips: chipsFor(p.leader), title: k === ME ? 'You: ' + ld.name : p.name + ': ' + ld.name, kind: 'Party leader · ' + CLASS_INFO[ld.cls].name, line: cardText(ld).line, goal: prog,
    good: k === ME ? cardText(ld).good : 'Their leader bonus: ' + cardText(ld).good.replace('Your', 'their'), bad: k === ME ? cardText(ld).bad : 'They win if they reach 3 monsters or all 7 types first.', acts });
}
function monsterCard(i) {
  const c = S.monsters[i], d = def(c), t = cardText(d), meP = S.players[ME], acts = []; const ab = 2 * rewards(meP, 'attack');
  const ok = canAttack(meP, c);
  if (myMain() && ok && S.ap >= COST.attack) acts.push({ label: 'Attack · 2 actions', ic: 'sword', cls: 'primary', go: () => commit({ p: ME, t: 'attack', m: i }) });
  const kind = 'Monster · needs ' + needText(d.need) + (ok ? ' · you have it' : ' · you do not have it yet');
  sheet({ art: artOf(c), marksHtml: cornerMarks(d), chips: chipsFor(c), title: d.name, kind, line: t.line, goal: 'Slay 3 monsters to win.', good: t.good, bad: t.bad, acts });
}
function slainCard(c, k) { const d = def(c); sheet({ art: artOf(c), marksHtml: cornerMarks(d), chips: chipsFor(c), title: d.name, kind: 'Slain by ' + who(k), line: 'This monster was slain. Its reward stays with ' + (k === ME ? 'you' : S.players[k].name) + '.', good: k === ME ? REWARD_TEXT[d.reward] : '', bad: k === ME ? '' : 'They keep this reward: ' + REWARD_TEXT[d.reward] }); }
function deckCard() { sheet({ art: 'art/back.webp', title: 'Draw pile', kind: S.deck.length + ' cards left', line: 'Take the top card into your hand.', good: 'More cards, more choices.', bad: 'It costs 1 of your 3 actions.', acts: myMain() && S.ap >= COST.draw ? [{ label: 'Draw · 1 action', ic: 'cards', cls: 'primary', go: () => commit({ p: ME, t: 'draw' }) }] : [] }); }
function discardCard() { const top = S.discard[S.discard.length - 1]; sheet({ art: top ? artOf(top) : null, marksHtml: top ? cornerMarks(def(top)) : '', ic: 'layers', title: 'Discard pile', kind: S.discard.length + ' cards', line: 'Used and lost cards go here.', good: 'Drakes, Coatls and the Egg of Return can bring cards back.', bad: 'Your destroyed dragons end up here.' }); }
function redrawCard() { sheet({ ic: 'shuffle', title: 'New hand', line: 'Throw away your whole hand and draw 5 new cards.', good: 'Fresh cards when your hand is bad.', bad: 'It costs all 3 actions.', acts: myMain() && S.ap >= COST.redraw ? [{ label: 'New hand · 3 actions', ic: 'shuffle', cls: 'primary', go: () => commit({ p: ME, t: 'redraw' }) }] : [] }); }
function endCard() { sheet({ ic: 'check', title: 'End turn', line: 'Stop now and let the next player go.', good: 'Saves nothing: unused actions are lost.', bad: S.ap ? 'You still have ' + S.ap + ' action' + (S.ap > 1 ? 's' : '') + ' left.' : '', acts: myMain() ? [{ label: 'End turn', ic: 'check', cls: 'primary', go: () => commit({ p: ME, t: 'end' }) }] : [] }); }
function turnCard() { const n = S.need; sheet({ ic: 'clock', title: pillText(), line: S.turn === ME ? 'You have ' + S.ap + ' action' + (S.ap === 1 ? '' : 's') + ' left this turn.' : S.players[S.turn].name + ' is playing.', good: 'Draw 1 · Play a card 1 (a dragon gets a free roll) · Roll a dragon 1 · Attack 2 · New hand 3.', bad: n.k === 'mod' || n.k === 'challenge' ? 'Others can answer with dice and challenge cards.' : '' }); }
function goalCard() {
  const meP = S.players[ME], have = classesOf(meP), missing = CLASSES.filter((c) => !have.has(c)).map((c) => CLASS_INFO[c].name);
  const rivals = S.players.map((p, k) => ({ p, k })).filter((x) => x.k !== ME).sort((a, b) => b.p.slain.length * 3 + classesOf(b.p).size - (a.p.slain.length * 3 + classesOf(a.p).size))[0];
  sheet({ ic: 'trophy', title: 'Goal', line: 'Win by slaying 3 monsters, or by having all 7 dragon types in your party. Your leader counts as one type.',
    goal: 'You: ' + meP.slain.length + ' of 3 monsters, ' + have.size + ' of 7 types.' + (missing.length ? ' Missing: ' + missing.join(', ') + '.' : ''),
    bad: rivals ? rivals.p.name + ': ' + rivals.p.slain.length + ' of 3 monsters, ' + classesOf(rivals.p).size + ' of 7 types.' : '' });
}
function logCard() {
  const body = el('<div class="log"></div>'); S.ev.slice(-14).reverse().forEach((e) => body.append(el('<div class="' + (e.p === ME ? 'mine' : '') + '">' + esc(e.txt.replace(/^You's/, 'Your')) + '</div>')));
  sheet({ ic: 'book', title: 'Log', line: 'What just happened, newest first.', body });
}
function menuCard() {
  sheet({ ic: 'menu', title: 'Menu', line: net ? 'Your online game saves by itself. Come back with Continue.' : 'Your game saves after every move.',
    acts: [
      { label: 'Save and exit', ic: 'save', go: () => { saveSolo(); location.reload(); } },
      { label: 'How to play', ic: 'help', go: () => openHowTo() },
      { label: 'Card list', ic: 'cards', go: () => openCardList(catalogCard) },
      { label: sfx.muted ? 'Sound on' : 'Sound off', ic: sfx.muted ? 'sound' : 'mute', go: () => { sfx.toggle(); } },
      { label: calm ? 'Motion on' : 'Calm motion', ic: 'eye', go: () => { calm = !calm; localStorage.setItem('dragonSlay:calm', calm ? '1' : '0'); document.body.classList.toggle('reduce', calm); } },
      { label: 'Speed: ' + ({ normal: 'Normal', fast: 'Fast', instant: 'Instant' })[speed], ic: 'repeat', go: () => { speed = speed === 'normal' ? 'fast' : speed === 'fast' ? 'instant' : 'normal'; localStorage.setItem('dragonSlay:speed', speed); if (speed === 'instant') fastForward(); menuCard(); } },
    ] });
}
function rulesCard() {
  sheet({ ic: 'help', title: 'How to play', line: 'You get 3 actions each turn. Draw 1, play a card 1, roll a dragon 1, attack a monster 2, new hand 3.',
    goal: 'Slay 3 monsters, or have all 7 dragon types.', good: 'Roll 2 dice to use a dragon power. Meet a monster\'s needs, then roll to slay it.', bad: 'Others can change your rolls with dice cards and stop your cards with challenges.' });
}
function endScreen() {
  if ($('.endscr')) return; const w = S.over, p = S.players[w.p], won = w.p === ME;
  if (net) lb.endGame(); else lb.clearSolo();
  const scr = el('<div class="screen endscr ' + (won ? '' : 'lose') + '"><div class="pic" style="--art:url(' + artOf(p.leader) + ')"></div><div class="title">' + (won ? 'You win!' : esc(p.name) + ' wins') + '</div><div class="sub">' + (w.why === 'slain' ? '3 monsters slain' : 'All 7 dragon types') + '</div><div class="col"></div></div>');
  const again = el('<button class="btn primary">' + icon('repeat') + (net ? 'Start screen' : 'New game') + '</button>');
  again.onclick = () => { lb.clearSolo(); location.reload(); }; $('.col', scr).append(again);
  const look = el('<button class="btn">' + icon('eye') + 'See the table</button>'); look.onclick = () => scr.remove(); $('.col', scr).append(look);
  document.body.append(scr);
}

boot();

// Challenge window: show which card is being played, by whom, and what happens if you let it go.
function challengeEffectText(c, from) {
  const d = def(c), who2 = from === ME ? 'You' : S.players[from].name;
  if (d.type === 'hero') return 'If you let it go: ' + d.name + ' joins ' + (from === ME ? 'your' : who2 + "'s") + ' party, and they may roll it for free.';
  if (d.type === 'item') return 'If you let it go: ' + who2 + ' put' + (from === ME ? '' : 's') + ' ' + d.name + ' on one of their dragons.';
  if (d.type === 'magic') return 'If you let it go: ' + fxText(d.fx);
  return 'If you let it go: the card works.';
}
function challengePanel() {
  const { c, from } = S.stack, d = def(c);
  const who2 = from === ME ? 'You' : S.players[from].name;
  const roll = d.type === 'hero' ? '<span class="chip2 rollchip">' + icon('dice', 16) + 'Roll ' + d.roll + '+ · ' + pct(p2d6(d.roll)) + '</span>' : '';
  const p = el('<div class="chpanel"><button class="chcard cd md" style="--art:url(' + artOf(c) + ')" aria-label="' + esc(d.name) + '">' + cornerMarks(d) + '</button>' +
    '<div class="chtext"><b>' + esc(who2 + (from === ME ? ' play ' : ' plays ') + d.name + '. Challenge it?') + '</b>' + (roll ? '<div class="chroll">' + roll + '</div>' : '') +
    '<span>' + esc(challengeEffectText(c, from)) + '</span></div></div>');
  p.querySelector('.chcard').onclick = () => catalogCard(c);
  return p;
}

// Forced-choice prompts: plain words for what you must do and why, the source card, and what to tap.
function choicePrompt() {
  const n = S.need; if (S.over || n.p !== ME || busy) return null;
  let title = '', why = '', tap = '', src = null, tone = 'bad';
  const srcName = n.src ? def(n.src).name : '';
  if (equip) { title = 'Put ' + def(equip).name + ' on a dragon'; why = 'Gear gives that dragon a bonus on its rolls.'; tap = 'Tap a highlighted dragon in your party.'; src = equip; tone = 'good'; }
  else if (n.k === 'sacrifice') { src = n.src || null; title = (srcName ? srcName + "'s attack: " : '') + 'choose 1 of your dragons to lose'; why = 'You rolled low, so the monster hurts you.'; tap = 'Tap a highlighted dragon, then tap "Lose this one".'; }
  else if (n.k === 'discard') {
    src = n.src || null;
    title = 'Throw away ' + n.n + ' card' + (n.n === 1 ? '' : 's') + ' from your hand';
    why = srcName ? srcName + ' hurt you.' : 'Your hand is over the limit at the end of your turn.';
    tap = 'Tap a highlighted card in your hand, then tap "Discard".';
  } else if (n.k === 'target') {
    src = n.src || null; tone = 'good';
    const fx = n.fx;
    const verb = fx.k === 'destroy' ? 'destroy 1 dragon in another party' : fx.k === 'stealHero' ? 'steal 1 dragon from another party' : 'take a card from another player';
    title = (srcName ? srcName + ': ' : '') + 'choose who to ' + verb;
    why = 'Your power worked.';
    tap = fx.k === 'stealHand' ? 'Tap a highlighted player, then tap "Take a card".' : 'Tap a highlighted dragon, then tap "' + (fx.k === 'destroy' ? 'Destroy' : 'Steal') + '".';
  } else return null;
  const card = src ? '<button class="chcard cd md" style="--art:url(' + artOf(src) + ')" aria-label="' + esc(def(src).name) + '">' + cornerMarks(def(src)) + '</button>' : '';
  const p = el('<div class="chpanel prompt ' + tone + '">' + card + '<div class="chtext"><b>' + esc(title) + '</b><span>' + esc(why) + '</span><span class="tap">' + esc(tap) + '</span></div></div>');
  if (src) p.querySelector('.chcard').onclick = () => catalogCard(src);
  return p;
}
