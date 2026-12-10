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

let S = null;          // current game state (see rules.js)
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
    ME = 0; seenEv = S.evId; buildTable(); render(); saveSolo(); schedule();
  } else startOnline(res);
}
function pickRivals() {
  return new Promise((resolve) => {
    const scr = el('<div class="screen"><div class="title" style="font-size:26px">Rivals</div><div class="sub">How many computer dragons do you play against?</div><div class="pick"></div></div>');
    [1, 2, 3].forEach((n) => { const b = el('<button class="btn ' + (n === 2 ? 'primary' : '') + '">' + icon(n === 1 ? 'user' : 'users', 22) + n + ' rival' + (n > 1 ? 's' : '') + '</button>'); b.onclick = () => { sfx.click(); scr.remove(); resolve(n); }; $('.pick', scr).append(b); });
    document.body.append(scr);
  });
}
function saveSolo() { if (!net && S) { if (S.over) lb.clearSolo(); else lb.saveSolo(S, { turn: Math.ceil(S.turnNo / S.players.length) }); } }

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
  if (!S) { ME = Math.max(0, ns.players.findIndex((p) => p.seat === net.seat)); S = ns; seenEv = ns.evId; render(); schedule(); return; }
  if (busy) pendingState = ns; else show(ns);
}

// ---------- the game loop ----------
function commit(a) {
  if (busy || !S || S.over) return;
  let ns; try { ns = apply(S, a); } catch (e) { toast(e.message); return; }
  ns.v = (S.v || 0) + 1;
  if (net) net.room.put('st', { v: ns.v, j: JSON.stringify(ns) }).catch(() => toast('No connection. Try again.'));
  equip = null; show(ns);
}
async function show(ns) {
  busy = true; closeSheet(); clearTimeout(botTimer);
  const evs = ns.ev.filter((e) => e.id > seenEv); seenEv = ns.evId; S = ns;
  for (const e of evs) await animate(e);
  busy = false; render(); saveSolo();
  if (pendingState && pendingState.v > S.v) { const p = pendingState; pendingState = null; return show(p); }
  schedule();
}
function schedule() {
  clearTimeout(botTimer);
  if (!S) return;
  if (S.over) { endScreen(); return; }
  const n = S.need;
  if (!net && S.players[n.p].bot) { botTimer = setTimeout(() => commit(decide(S, n.p)), calm ? 350 : 700); return; }
  if (net && n.p !== ME && S.turn === ME && (n.k === 'challenge' || n.k === 'mod')) {
    const v = S.v; botTimer = setTimeout(() => { if (S.v === v) commit({ p: n.p, t: 'pass' }); }, AUTO_PASS_MS);
  }
}
const who = (p) => (p === ME ? 'You' : S.players[p].name);

// ---------- event animations (readable turns with short pauses) ----------
function stage(html, cls = '') { const st = $('#stage'); st.innerHTML = ''; if (html) st.append(el('<div class="' + cls + '" style="display:flex;flex-direction:column;align-items:center;gap:10px">' + html + '</div>')); return st.firstElementChild; }
const bigCard = (c, extra = '') => '<div class="cd lg fly-in ' + extra + '" style="--art:url(' + artOf(c) + ')">' + cornerMarks(def(c)) + '<i class="nm">' + esc(def(c).name) + '</i></div>';
const caption = (p, t) => '<div class="who ' + (p === ME ? 'mine' : '') + '">' + esc(t) + '</div>';
async function animate(e) {
  const mine = e.p === ME, slow = mine ? 0.6 : 1;
  switch (e.t) {
    case 'turn': render(); if (mine) sfx.turn(); await wait(350); break;
    case 'play': sfx.card(); stage(caption(e.p, who(e.p) + (mine ? ' play' : ' plays')) + bigCard(e.c)); await wait(900 * slow); stage(''); break;
    case 'challenge': {
      sfx.dice(); const ef = rollEffect({ kind: 'challenge', p: e.p, from: e.vs, c: e.c });
      const box = stage(caption(e.p, who(e.p) + ' challenge' + (mine ? '' : 's') + '!') + bigCard(e.c) + '<div class="who">' + e.a + ' vs ' + e.b + '</div><div class="fxline ' + ef.tone + '">' + esc(ef.txt) + '</div>');
      await wait(700); if (e.won) { box.querySelector('.cd').classList.add('smash'); sfx.bad(); flash('#ff3b3b', true); } else sfx.good();
      await wait(900); stage(''); break;
    }
    case 'roll': rollView = { kind: e.c.startsWith('m_') ? 'attack' : 'hero', p: e.p, c: e.c, d: e.d, bonus: e.bonus, need: e.need, mods: [] }; sfx.dice(); await drawRoll(true); await wait(350 * slow); break;
    case 'mod': if (rollView) { rollView.mods.push({ p: e.p, v: e.v }); sfx.click(); await drawRoll(false); } await wait(500); break;
    case 'rollEnd': case 'slay': case 'hurt': {
      if (rollView) { rollView.total = e.total; await drawRoll(false, e.ok ? 'win' : 'miss'); }
      if (e.t === 'slay') { sfx.slay(); flash('#ffd23f', true); }
      else if (e.t === 'hurt') { sfx.hurt(); flash('#ff3b3b', true); }
      else if (e.ok) { sfx.good(); flash('#5cf08a'); } else sfx.bad();
      await wait(e.t === 'slay' ? 1100 : 800); rollView = null; stage(''); break;
    }
    case 'destroy': sfx.hurt(); stage(caption(e.p, e.txt) + bigCard(e.c, 'smash')); flash('#ff3b3b', true); await wait(900); stage(''); break;
    case 'steal': sfx.card(); stage(caption(e.p, e.txt) + bigCard(e.c)); await wait(900); stage(''); break;
    case 'stealHand': case 'othersDiscard': case 'dig': case 'ap': case 'fizzle': case 'draw':
      if (e.t !== 'draw' || !mine) { sfx.card(); stage(caption(e.p, e.txt)); await wait(e.t === 'draw' ? 500 : 800); stage(''); } else { sfx.card(); await wait(150); }
      break;
    case 'win': sfx.win(); await wait(400); break;
    default: await wait(80);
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
  return el('<div class="cd ' + size + ' ' + cls + '" style="--art:url(' + artOf(c) + ')">' + cornerMarks(d) + nm + '</div>');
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
  if (!S || !$('#app')) return;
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
    const row = el('<div class="foe ' + (S.turn === k ? 'act' : '') + '"></div>');
    const ld = cardEl(p.leader, 'md', mk.leader[k] || '', false); ld.onclick = () => playerCard(k); row.append(ld);
    const party = el('<div class="party"></div>'); p.party.forEach((h) => party.append(heroEl(h, k, 'sm', mk)));
    row.append(party);
    const side = el('<div class="fside"></div>');
    const backs = el('<div class="backs" aria-label="' + esc(p.name) + ' hand: ' + p.hand.length + '"></div>'); for (let i = 0; i < p.hand.length; i++) backs.append(el('<div class="cd back"></div>'));
    side.append(backs, trophyRack(p, k));
    backs.onclick = () => playerCard(k); row.append(side); foes.append(row);
  }
  // monsters + piles
  const mons = $('#mid .mons'); mons.innerHTML = '';
  S.monsters.forEach((c, i) => { const e = cardEl(c, 'lg', mk.mon[i] || ''); e.onclick = () => monsterCard(i); mons.append(e); });
  const piles = $('#mid .piles'); piles.innerHTML = '';
  const dk = el('<div class="cd md back"><i class="nm">Draw ' + S.deck.length + '</i></div>'); dk.onclick = deckCard; piles.append(dk);
  const top = S.discard[S.discard.length - 1];
  const ds = top ? cardEl(top, 'md', '', false) : el('<div class="cd md empty"></div>'); ds.append(el('<i class="nm">Discard ' + S.discard.length + '</i>')); ds.onclick = discardPileView; piles.append(ds);
  // my party
  const meP = S.players[ME], mine = $('#mine'); mine.classList.toggle('act', myTurn && !S.over);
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
  for (let i = 0; i < WIN_SLAIN; i++) {
    const c = p.slain[i];
    if (!c) { rack.append(el('<div class="tslot empty"></div>')); continue; }
    const t = el('<button class="tslot full" style="--art:url(' + artOf(c) + ')" aria-label="Slain: ' + esc(def(c).name) + '">' + badge('monster', 'gold') + '</button>');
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
    '<div class="chtext"><b>' + esc(who2 + (from === ME ? ' are' : ' is') + ' playing ' + d.name) + '</b>' + (roll ? '<div class="chroll">' + roll + '</div>' : '') +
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
