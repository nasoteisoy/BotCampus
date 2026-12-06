// Forbidden Jungle (fan version) — phone UI, online sync and the step-by-step threat phase.
import { ui, makeHud, lobby, presence, showEnd, voteRematch, maybeStartRematch } from '../shared/lobby.js';
import { createSpaceAudio } from '../shared/sfx.js';
import { icon } from '../shared/icons.js';
import * as E from './engine.js';
import { createBoard, tileKind, KIND_ICON, SYM_COLORS } from './board3d.js';

const { el, $ } = ui;
const FAN_NOTE = 'Fan-made version for play at home, based on Forbidden Jungle by Matt Leacock (Gamewright). All art, icons and text here are our own.';
const audio = createSpaceAudio();
const ROLE_ICON = { navigator: 'compass', explorer: 'boot', healer: 'pulse', spelunker: 'pick', biologist: 'scope', chemist: 'flask' };
const ROLE_POWER = {
  navigator: ['Send', 'Action: move your partner up to 2 tiles (the Ranger up to 4). Burrows count.'],
  explorer: ['Double move', 'Every Move action goes up to 2 tiles.'],
  healer: ['Heal', 'Action: fully heal someone on your tile. When you Move you can bring your partner along.'],
  spelunker: ['Dig', 'Standing on a burrow? One Move takes you to any tile.'],
  biologist: ['Sweep', 'Action: remove every hatchling and adult on your tile.'],
  chemist: ['Unweb', 'Action: remove every web on your tile. Adults can\'t sting you.'],
};
const KIND_TEXT = {
  config: ['Slider', 'Slide any tile through empty space. It must stop touching another tile. Webs on it tear off.'],
  compel: ['Herder', 'Push every hatchling and adult on one tile onto a tile next to it (or burrow to burrow).'],
  destruct: ['Blaster', 'Blow up any tile without heroes on it, with everything on it.'],
  portal: ['Skygate', 'Glow gems on all 4 sides, no aliens on it, both heroes here: press to escape!'],
  workshop: ['Gear Shed', 'Exploring it gives 2 gear cards.'],
  electrifier: ['Zapper', 'Any hatchling or adult that walks in gets zapped.'],
  nest: ['Den', 'Eggs appear here.'], tunnel: ['Burrow', 'Walk from one burrow to any other for 1 action. Hatchlings appear here.'],
  crystal: ['Glow gem', 'Put 4 of these around a skygate to power it.'], broken: ['Dead gem', 'Dark. Does nothing.'],
  landing: ['Crash Site', 'Where you crashed. Tile #1, so it sinks first.'],
};
const MACHINE_LABEL = { config: 'Slide', compel: 'Push', destruct: 'Blast', portal: 'Escape' };
const EQ = { jet: ['rocket', 'Wings', 'Fly to any tile. You may bring your partner from your tile.'], throttle: ['clock', 'Hourglass', '+3 actions this turn.'], boom: ['bomb', 'Boom', 'Blow up a tile next to you (no heroes on it).'] };
const CARD_UI = {
  move: ['adult', 'Crawl + sting', 'Every hatchling and adult walks 1 tile toward this symbol on its tile. Then adults sting.'],
  web: ['web', 'Spin webs', 'Each adult adds a web on this side of its tile.'],
  spawn: ['egg', 'Spawn', '1 egg for every adult.'], hatch: ['hatch', 'Hatch', 'Every egg becomes a hatchling.'], grow: ['adult', 'Grow', 'Every hatchling becomes an adult.'],
  eggs: ['nest', 'Eggs found', '1 egg on every den.'], hatchemerge: ['tunnel', 'Hatchlings out', '1 hatchling in every burrow.'], adultemerge: ['portal', 'Adults out', '1 adult on every skygate (no sting).'],
  collapse: ['arrowup', 'Sinkhole', 'The lowest-numbered explored tile sinks away.'], rise: ['alert', 'Danger up', 'The meter goes up 1.'], riseshuffle: ['shuffle', 'Danger up + shuffle', 'Meter up 1, then used cards go under the deck.'],
};
const SYM_NAME = ['blue square', 'red circle', 'yellow star', 'grey triangle'];
const symSvg = (k, s = 18) => {
  const c = SYM_COLORS[k]; const sh = k === 0 ? '<rect x="5" y="5" width="14" height="14"/>' : k === 1 ? '<circle cx="12" cy="12" r="8"/>' : k === 2 ? '<path d="m12 2 3 7h7l-5.5 4.5 2 7.5-6.5-4.5L5.5 21l2-7.5L2 9h7z"/>' : '<path d="M12 3 22 20H2z"/>';
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="${c}" stroke="#000" stroke-width="1.2">${sh}</svg>`;
};
const LOSE_WHY = { overrun: 'Out of pieces: the alien supply ran out', burst: 'Danger maxed: the meter burst', poisoned: 'Poisoned: someone ran out of health', sinkhole: 'Lost in a sinkhole', marooned: 'Stranded: a glow gem or every skygate is gone' };

// ---------- state ----------
let room, me, solo, st = null, shownV = 0, undoStack = [], lastWrite = 0, mode = null, endShown = false, drivingV = -1, hud, pres, game = 1, endCard = null;
let board; let lastPips = [], lastHp = {};
const actor = () => (solo ? st.turn : me);
const myTurn = () => st && st.phase === 'act' && (solo || st.turn === me);
const heroName = (p) => E.ROLES[st.heroes[p].role].label;

// ---------- DOM ----------
function buildUi() {
  document.body.append(el(`<div class="strip" id="strip">
    <button class="chip threat" id="sThreat" aria-label="Danger meter">${icon('alert', 18)}<b id="sRate">2</b><span class="meter" id="sMeter"></span></button>
    <button class="chip" id="sEgg" aria-label="Eggs left">${icon('egg', 18)}<b></b></button>
    <button class="chip" id="sHatch" aria-label="Hatchlings left">${icon('hatch', 18)}<b></b></button>
    <button class="chip" id="sAdult" aria-label="Adults left">${icon('adult', 18)}<b></b></button>
    <button class="chip" id="sWeb" aria-label="Webs left">${icon('web', 18)}<b></b></button>
    <button class="chip" id="sDeck" aria-label="Jungle cards">${icon('cards', 18)}</button>
    <button class="chip" id="sHelp" aria-label="Guide">${icon('book', 18)}</button></div>`));
  document.body.append(el(`<button class="fab" id="sZoom" aria-label="Zoom in on the active hero">${icon('zoomin', 24)}</button>`));
  document.body.append(el(`<div class="prompt hide" id="prompt"><span></span><button class="btn mini" id="pX" aria-label="Cancel">${icon('x', 18)}</button></div>`));
  document.body.append(el(`<div class="panel" id="panel">
    <div class="heroes" id="heroes"></div>
    <div class="acts"><div class="apips" id="pips"></div><div class="who" id="who"></div></div>
    <div class="abar" id="bar">
      <button class="act" data-a="move">${icon('boot', 22)}<span>Move</span></button>
      <button class="act" data-a="remove">${icon('hand', 22)}<span>Remove</span></button>
      <button class="act" data-a="explore">${icon('flip', 22)}<span>Explore</span></button>
      <button class="act" data-a="machine">${icon('cog', 22)}<span>Machine</span></button>
      <button class="act" data-a="power">${icon('star', 22)}<span>Power</span></button>
      <button class="act" data-a="undo">${icon('undo', 22)}<span>Undo</span></button>
      <button class="act end" data-a="end">${icon('hourglass', 22)}<span>End</span></button>
    </div></div>`));
  document.body.append(el('<div class="tcard hide" id="tcard"></div>'));
  $('#pX').onclick = () => setMode(null);
  $('#bar').onclick = (e) => { const b = e.target.closest('.act'); if (b) { audio.click(); onAction(b.dataset.a); } };
  $('#sHelp').onclick = guide;
  $('#sDeck').onclick = deckSheet;
  $('#sZoom').onclick = () => { audio.click(); const on = !board.zoomed; board.setZoom(on); $('#sZoom').innerHTML = icon(on ? 'zoomout' : 'zoomin', 24); $('#sZoom').classList.toggle('on', on); if (on) ui.toast('Drag to look around', 1600); };
  $('#sThreat').onclick = () => info('alert', 'Danger meter', `Draw ${E.threatRate(st)} jungle cards after each turn. ${E.LADDER.length - 1 - st.rate} steps to the burst (you lose). Started on ${E.DIFFS[st.diff]}.`);
  const sup = { sEgg: ['egg', 'Eggs', 'eggs'], sHatch: ['hatch', 'Hatchlings', 'hatch'], sAdult: ['adult', 'Adults', 'adults'], sWeb: ['web', 'Webs', 'webs'] };
  for (const [id, [ic, name, k]] of Object.entries(sup)) $('#' + id).onclick = () => info(ic, name + ' left: ' + E.supplyLeft(st, k), `If the game needs one and none are left, you lose. ${E.SUPPLY[k]} in the box.`);
  const ro = () => {
    const panelH = innerHeight - $('#panel').getBoundingClientRect().top;
    document.documentElement.style.setProperty('--panelH', panelH + 'px');
    const land = matchMedia('(orientation: landscape)').matches;
    if (board) board.setInsets($('#strip').getBoundingClientRect().bottom + (land ? 6 : 50), land ? 8 : panelH + 6, land ? $('#panel').offsetWidth : 0);
  };
  addEventListener('resize', () => setTimeout(ro, 50)); setTimeout(ro, 60);
  if (window.ResizeObserver) new ResizeObserver(ro).observe($('#panel'));
}

// ---------- sheets ----------
let sheetEl = null;
function closeSheet() { if (sheetEl) { sheetEl.remove(); sheetEl = null; } }
function sheet(html, buttons = []) {
  closeSheet();
  sheetEl = el(`<div class="sheetwrap"><div class="sheet">${html}<div class="sbtns"></div></div></div>`);
  // A tap on the board opens sheets right under the finger; the phone's follow-up "ghost click" must not close it or press a button.
  const opened = performance.now(); const fresh = () => performance.now() - opened < 350;
  sheetEl.onclick = (e) => { if (e.target === sheetEl && !fresh()) closeSheet(); };
  const row = $('.sbtns', sheetEl);
  for (const b of [...buttons, { ic: 'x', label: 'Close', fn: () => {} }]) { const x = el(`<button class="btn ${b.primary ? 'primary' : ''}">${icon(b.ic, 20)}${b.label}</button>`); x.onclick = () => { if (fresh()) return; audio.click(); closeSheet(); b.fn(); }; row.append(x); }
  document.body.append(sheetEl);
}
function info(ic, title, text, buttons) { sheet(`<div class="shead">${icon(ic, 34)}<b>${title}</b></div><p>${text}</p>`, buttons); }

function guide() {
  const sec = (t, rows) => `<div class="gsec"><h3>${t}</h3>${rows.map(([ic, a, b]) => `<div class="grow2">${typeof ic === 'string' && ic.startsWith('<svg') ? ic : icon(ic, 26)}<div><b>${a}</b><span>${b}</span></div></div>`).join('')}</div>`;
  sheet(`<div class="guide">
    ${sec('Goal', [['portal', 'Power a skygate', '4 glow gems touching its 4 sides, no aliens on it, both heroes on it. Press it.']])}
    ${sec('Your turn', [['star', 'Up to 4 actions', 'Then the jungle draws cards.'], ['boot', 'Move', 'Up, down, left, right. Webs block. Burrow to burrow works.'], ['hand', 'Remove', 'Take 1 adult, hatchling, egg or web off your tile.'], ['flip', 'Explore', 'Flip your tile when nothing is on it. Gear symbols give cards.'], ['cog', 'Machine', 'Use the machine on your tile.'], ['undo', 'Undo', 'Take back an action this turn (not an Explore).']])}
    ${sec('Machines', Object.entries(KIND_TEXT).filter(([k]) => ['config', 'compel', 'destruct', 'portal', 'electrifier', 'workshop'].includes(k)).map(([k, [a, b]]) => [KIND_ICON[k], a, b]))}
    ${sec('Places', [['nest', 'Den', 'Eggs show up.'], ['tunnel', 'Burrow', 'Shortcut. Hatchlings show up.'], ['crystal', 'Glow gem', 'Lit ones power skygates.'], ['crystalx', 'Dead gem', 'Useless.']])}
    ${sec('Aliens', [['egg', 'Egg', 'Harmless. Hatches.'], ['hatch', 'Hatchling', 'Walks. Grows up.'], ['adult', 'Adult', 'Walks, stings, spins webs, lays eggs.'], ['web', 'Web', 'Blocks the edge between two tiles.']])}
    ${sec('Jungle cards', Object.values(CARD_UI).map(([ic, a, b]) => [ic, a, b]))}
    ${sec('Which way?', [0, 1, 2, 3].map((k) => [symSvg(k, 26), SYM_NAME[k], 'Each tile shows its own symbols on its edges. A card with this symbol sends aliens across that edge.']))}
    ${sec('Heroes', Object.entries(ROLE_POWER).map(([r, [a, b]]) => [ROLE_ICON[r], E.ROLES[r].label + ' · ' + a, b]))}
    ${sec('Gear', Object.values(EQ).map(([ic, a, b]) => [ic, a, b]))}
    ${sec('You lose if', [['egg', 'Out of pieces', 'An alien or web is needed and the box has too few.'], ['alert', 'Danger maxed', 'The danger meter bursts.'], ['heart', 'Poisoned', 'Anyone hits 0 health.'], ['arrowup', 'Sinkhole', 'Your tile sinks, nothing is next to it, no Wings.'], ['crystalx', 'Stranded', 'A glow gem or all 4 skygates are gone.']])}
    <p class="fan">${FAN_NOTE}</p></div>`);
}
function deckSheet() {
  const mk = (id) => { const c = E.TCARD[id]; const [ic, name] = CARD_UI[c.kind]; return `<div class="cmini">${icon(ic, 20)}${c.color !== undefined ? symSvg(c.color, 14) : ''}<span>${name}</span></div>`; };
  sheet(`<div class="shead">${icon('cards', 30)}<b>Jungle cards</b></div><p>${st.threat.draw.length} left in the deck. Used so far:</p><div class="minis">${[...st.threat.disc, ...st.threat.cur].reverse().map(mk).join('') || '<span>None yet</span>'}</div>`);
}
function tileSheet(n) {
  const t = st.tiles[n]; if (!t) return; const d = E.DEF[n];
  const kind = tileKind(d); const [name, text] = t.exp ? KIND_TEXT[kind] : d.crystal ? ['Gem tile (unexplored)', 'Lit or broken? Explore to find out.'] : ['Unexplored jungle', 'Stand here with nothing on it and Explore.'];
  const extras = t.exp ? [d.nest && kind !== 'nest' ? [icon('nest', 20), 'Den'] : null, d.tunnel && kind !== 'tunnel' ? [icon('tunnel', 20), 'Burrow'] : null].filter(Boolean) : [];
  const pieces = [['adults', 'adult'], ['hatch', 'hatch'], ['eggs', 'egg']].filter(([k]) => t[k]).map(([k, ic]) => `<span class="pc">${icon(ic, 20)}<b>${t[k]}</b></span>`).join('');
  const wb = E.tileWebTotal(st, n); const heroes = E.heroesOn(st, n).map((p) => `<span class="pc" style="color:${E.ROLES[st.heroes[p].role].color}">${icon(ROLE_ICON[st.heroes[p].role], 20)}</span>`).join('');
  const arrows = ['↑', '→', '↓', '←'];
  const syms = [0, 1, 2, 3].map((s) => `<span class="pc">${arrows[s]}${symSvg(E.sideColor(st, n, s))}</span>`).join('');
  const portal = t.exp && d.machine === 'portal' ? `<p>${icon('crystal', 16)} ${E.litAround(st, n)}/4 glow gems touching</p>` : '';
  info(t.exp ? KIND_ICON[kind] : d.crystal ? 'crystal' : 'eye', (t.exp ? '#' + n + ' ' : '') + name,
    `${text}${extras.length ? '<br>' + extras.map(([i, l]) => i + ' ' + l).join(' · ') : ''}</p>${portal}
     <div class="pcs">${pieces}${wb ? `<span class="pc">${icon('web', 20)}<b>${wb}</b></span>` : ''}${heroes}</div>
     <div class="pcs syms">${syms}</div><p class="small">Edge symbols: aliens cross the edge that matches the card.`);
}

// ---------- HUD refresh ----------
function refresh() {
  if (!st) return;
  $('#sRate').textContent = E.threatRate(st) === 'burst' ? '!' : E.threatRate(st);
  $('#sMeter').innerHTML = E.LADDER.slice(0, -1).map((v, i) => `<i class="${i < st.rate ? 'past' : i === st.rate ? 'now' : ''} r${v}"></i>`).join('');
  $('#sEgg b').textContent = E.supplyLeft(st, 'eggs'); $('#sHatch b').textContent = E.supplyLeft(st, 'hatch');
  $('#sAdult b').textContent = E.supplyLeft(st, 'adults'); $('#sWeb b').textContent = E.supplyLeft(st, 'webs');
  for (const [id, k] of [['sEgg', 'eggs'], ['sHatch', 'hatch'], ['sAdult', 'adults'], ['sWeb', 'webs']]) $('#' + id).classList.toggle('low', E.supplyLeft(st, k) <= 3);
  // heroes
  const order = solo ? ['p1', 'p2'] : [me, E.other(me)];
  $('#heroes').innerHTML = order.map((p) => {
    const h = st.heroes[p]; const r = E.ROLES[h.role]; const max = E.maxHp(h);
    const hearts = max ? Array.from({ length: max }, (_, i) => `<i class="hp ${i < h.hp ? 'on' : ''}">${icon('heart', 14)}</i>`).join('') : `<i class="imm">${icon('flask', 14)}immune</i>`;
    const cards = h.eq.map((c) => { const k = c.replace(/\d+$/, ''); return `<button class="eq" data-card="${c}" data-p="${p}">${icon(EQ[k][0], 16)}<span>${EQ[k][1]}</span></button>`; }).join('');
    return `<div class="hero ${st.turn === p ? 'on' : ''}" data-p="${p}"><button class="rolei" data-role="${p}" style="background:${r.color}">${icon(ROLE_ICON[h.role], 20)}</button>
      <div class="hinfo"><b>${r.label}${!solo && p === me ? ' <small class="you">you</small>' : ''}</b><div class="hearts">${hearts}</div></div><div class="eqs">${cards}</div></div>`;
  }).join('');
  for (const p of order) { const hp = st.heroes[p].hp; if (lastHp[p] !== undefined && hp < lastHp[p]) $('.hero[data-p=' + p + ']', $('#heroes')).classList.add('hurt'); lastHp[p] = hp; }
  board.setFocus(st.heroes[st.turn].at);
  $('#heroes').querySelectorAll('.rolei').forEach((b) => (b.onclick = () => { const p = b.dataset.role; const role = st.heroes[p].role; info(ROLE_ICON[role], E.ROLES[role].label + ' · ' + ROLE_POWER[role][0], ROLE_POWER[role][1] + (E.maxHp(st.heroes[p]) ? ` Health ${st.heroes[p].hp}/${E.maxHp(st.heroes[p])}.` : '')); }));
  $('#heroes').querySelectorAll('.eq').forEach((b) => (b.onclick = () => equipSheet(b.dataset.p, b.dataset.card)));
  const pips = Math.max(4, st.acts); const prevOn = lastPips;
  lastPips = st.phase === 'act' ? Array.from({ length: pips }, (_, i) => i < st.acts) : [];
  $('#pips').innerHTML = lastPips.map((on, i) => `<i class="${on ? 'on' : ''} ${on && !prevOn[i] ? 'in' : !on && prevOn[i] ? 'spent' : ''}"></i>`).join('');
  const whoTxt = st.over ? (st.over.win ? 'Escaped!' : 'Lost') : st.phase === 'threat' ? 'The jungle moves…' : st.phase === 'pending' ? 'Tile falling!' : (solo ? heroName(st.turn) + "'s turn" : st.turn === me ? 'Your turn' : heroName(st.turn) + "'s turn");
  $('#who').textContent = whoTxt;
  if (hud) hud.setTurn(st.over ? '' : myTurn() ? 'mine' : st.phase === 'act' ? 'foe' : '', solo ? 'Turn ' + st.turnNo : whoTxt, st.over ? (st.over.win ? 'trophy' : 'skull') : myTurn() ? 'star' : st.phase === 'act' ? 'hourglass' : 'alert');
  const can = myTurn();
  const h = st.heroes[actor()]; const m = E.machineOf(st, h?.at);
  const bar = $('#bar');
  bar.classList.toggle('off', !can);
  bar.querySelector('[data-a="machine"]').innerHTML = `${icon(m ? KIND_ICON[m] : 'cog', 22)}<span>${m ? MACHINE_LABEL[m] : 'Machine'}</span>`;
  bar.querySelector('[data-a="power"]').innerHTML = `${icon(ROLE_ICON[h.role], 22)}<span>${ROLE_POWER[h.role][0].split(' ')[0]}</span>`;
  bar.querySelector('[data-a="undo"]').classList.toggle('dim', !undoStack.length);
  bar.querySelector('[data-a="end"]').classList.toggle('pulse', can && st.acts === 0);
  const ex = st.tiles[h.at]; bar.querySelector('[data-a="explore"]').classList.toggle('glow', can && ex && !ex.exp && !ex.adults && !ex.hatch && !ex.eggs && !E.tileWebTotal(st, h.at));
  if (m === 'portal' && can && !E.portalMissing(st, h.at).length) bar.querySelector('[data-a="machine"]').classList.add('glow'); else bar.querySelector('[data-a="machine"]').classList.remove('glow');
}

// ---------- modes ----------
function setMode(m, text) {
  mode = m; const p = $('#prompt');
  if (!m) { p.classList.add('hide'); board.setHighlights([]); board.setGhosts([]); return; }
  p.classList.remove('hide'); $('span', p).innerHTML = text;
}
function onAction(a) {
  if (!st || st.over) return;
  if (!myTurn()) { ui.toast(st.phase === 'act' ? 'Wait for ' + heroName(st.turn) : 'Wait — the jungle is moving'); return; }
  const who = actor(); const h = st.heroes[who]; const t = st.tiles[h.at];
  if (a === 'undo') { if (!undoStack.length) { ui.toast('Nothing to undo'); return; } const prev = undoStack.pop(); commit({ ...prev, ev: [{ t: 'undo' }] }, true); return; }
  if (a === 'end') { if (st.acts > 0) sheet(`<div class="shead">${icon('hourglass', 30)}<b>End turn?</b></div><p>${st.acts} action${st.acts > 1 ? 's' : ''} left. Then ${E.threatRate(st)} jungle cards.</p>`, [{ ic: 'check', label: 'End turn', primary: true, fn: () => doAct(who, { a: 'end' }) }]); else doAct(who, { a: 'end' }); return; }
  if (st.acts < 1 && a !== 'power') { ui.toast('No actions left — tap End'); return; }
  if (a === 'move') {
    const tg = E.moveTargets(st, who); if (!tg.length) { ui.toast('No way out — webs or gaps'); return; }
    setMode({ kind: 'move', targets: tg }, `${icon('boot', 18)} Tap a glowing tile`); board.setHighlights(tg);
  }
  if (a === 'remove') {
    const opts = [];
    for (const [k, ic, nm] of [['adults', 'adult', 'Adult'], ['hatch', 'hatch', 'Hatchling'], ['eggs', 'egg', 'Egg']]) if (t[k]) opts.push({ ic, label: nm, fn: () => doAct(who, { a: 'remove', what: k }) });
    const arrows = ['↑', '→', '↓', '←'];
    for (const [k, v] of E.tileWebs(st, h.at)) { const [x, y] = k.split('~').map(Number); const o = x === h.at ? y : x; let side = 0; for (let s = 0; s < 4; s++) if (E.neighbor(st, h.at, s)?.n === o) side = s; opts.push({ ic: 'web', label: 'Web ' + arrows[side] + (v > 1 ? ' ×' + v : ''), fn: () => doAct(who, { a: 'remove', what: 'web', edge: k }) }); }
    if (!opts.length) { ui.toast('Nothing on your tile'); return; }
    sheet(`<div class="shead">${icon('hand', 30)}<b>Remove 1</b></div>`, opts);
  }
  if (a === 'explore') doAct(who, { a: 'explore' });
  if (a === 'machine') {
    const m = E.machineOf(st, h.at);
    if (!m) { ui.toast('No machine on your tile'); return; }
    if (m === 'portal') { const miss = E.portalMissing(st, h.at); if (miss.length) { info('portal', 'Skygate not ready', miss.join('<br>')); return; } doAct(who, { a: 'portal' }); return; }
    if (m === 'config') { const list = Object.values(st.tiles).filter((x) => E.slideOptions(st, x.n).length).map((x) => x.n); setMode({ kind: 'config1' }, `${icon('slide', 18)} Tap the tile to slide`); board.setHighlights(list); }
    if (m === 'compel') { const list = Object.values(st.tiles).filter((x) => x.adults || x.hatch).map((x) => x.n); if (!list.length) { ui.toast('No aliens to push'); return; } setMode({ kind: 'compel1' }, `${icon('magnet', 18)} Tap the aliens to push`); board.setHighlights(list); }
    if (m === 'destruct') { const list = Object.values(st.tiles).filter((x) => !E.heroesOn(st, x.n).length).map((x) => x.n); setMode({ kind: 'destruct' }, `${icon('bomb', 18)} Tap a tile to blow up`); board.setHighlights(list, 0xff5040); }
  }
  if (a === 'power') {
    const r = h.role;
    if (st.acts < 1 && ['navigator', 'healer', 'biologist', 'chemist'].includes(r)) { ui.toast('No actions left — tap End'); return; }
    if (r === 'explorer' || r === 'spelunker') { info(ROLE_ICON[r], ROLE_POWER[r][0], ROLE_POWER[r][1] + ' It works through Move.'); return; }
    if (r === 'biologist') doAct(who, { a: 'clearbugs' });
    if (r === 'chemist') doAct(who, { a: 'clearwebs' });
    if (r === 'healer') { const opts = E.heroesOn(st, h.at).filter((p) => E.maxHp(st.heroes[p])).map((p) => ({ ic: 'heart', label: heroName(p) + ' ' + st.heroes[p].hp + '/' + E.maxHp(st.heroes[p]), fn: () => doAct(who, { a: 'heal', target: p }) })); sheet(`<div class="shead">${icon('pulse', 30)}<b>Heal who?</b></div><p>Only someone on your tile.</p>`, opts); }
    if (r === 'navigator') { const o = E.other(who); const tg = st.heroes[o]; const list = E.reach(st, o, tg.at, tg.role === 'explorer' ? 4 : 2, true); if (!list.length) { ui.toast(heroName(o) + ' is stuck'); return; } setMode({ kind: 'nav', target: o }, `${icon('compass', 18)} Tap where ${heroName(o)} goes`); board.setHighlights(list, 0x7fd0ff); }
  }
}
function equipSheet(p, card) {
  const k = card.replace(/\d+$/, ''); const [ic, name, text] = EQ[k]; const holder = st.heroes[p];
  const mine = solo || p === me; const btns = [];
  const partner = E.other(p);
  if (mine && st.phase === 'act') {
    if (k === 'throttle') btns.push({ ic: 'clock', label: 'Use', primary: true, fn: () => doAct(p, { a: 'throttle', card }) });
    if (k === 'jet') btns.push({ ic: 'rocket', label: 'Use', primary: true, fn: () => { setMode({ kind: 'jet', card, p }, `${icon('rocket', 18)} Tap where to fly`); board.setHighlights(Object.keys(st.tiles).map(Number).filter((n) => n !== holder.at)); } });
    if (k === 'boom') btns.push({ ic: 'bomb', label: 'Use', primary: true, fn: () => { const l = E.neighbors(st, holder.at).filter((t) => !E.heroesOn(st, t.n).length).map((t) => t.n); if (!l.length) { ui.toast('Nothing next to you to blow up'); return; } setMode({ kind: 'boom', card, p }, `${icon('bomb', 18)} Tap a tile next to you`); board.setHighlights(l, 0xff5040); } });
  }
  if (mine && st.heroes[partner].at === holder.at && !st.over) btns.push({ ic: 'share', label: 'Give to ' + heroName(partner), fn: () => doAct(p, { a: 'pass', card, to: partner }) });
  info(ic, name, text + (mine ? '' : ' (Held by ' + heroName(p) + ')') + (mine && st.heroes[partner].at !== holder.at ? '<br><span class="small">Stand on the same tile to give it.</span>' : ''), btns);
}
function askBring(ic, title, yes, no, go) {
  sheet(`<div class="shead">${icon(ic, 30)}<b>${title}</b></div>`, [{ ic: 'users', label: yes, primary: true, fn: () => go(true) }, { ic: 'user', label: no, fn: () => go(false) }]);
}
function onTap(hit) {
  if (!st) return;
  if (hit.ghost) { if (mode?.kind === 'config2') { doAct(actor(), { a: 'config', tile: mode.tile, dir: hit.ghost.dir, dist: hit.ghost.dist }); setMode(null); } return; }
  const n = hit.n; const who = actor();
  if (!mode) { tileSheet(n); sendPing(n); return; }
  const m = mode;
  if (m.kind === 'move') {
    if (!m.targets.includes(n)) { ui.toast('Pick a glowing tile'); return; }
    const h = st.heroes[who]; const partner = E.other(who);
    if (h.role === 'healer' && st.heroes[partner].at === h.at) { setMode(null); askBring('pulse', `Bring ${heroName(partner)}?`, 'Bring', 'Go alone', (b) => doAct(who, { a: 'move', to: n, bring: b ? partner : undefined })); return; }
    setMode(null); doAct(who, { a: 'move', to: n }); return;
  }
  if (m.kind === 'nav') {
    const tg = st.heroes[m.target];
    if (tg.role === 'healer' && st.heroes[who].at === tg.at) { setMode(null); askBring('compass', `Ride along with the ${E.ROLES.healer.label}?`, 'Ride along', 'Send alone', (b) => doAct(who, { a: 'nav', target: m.target, to: n, bring: b ? who : undefined })); return; }
    setMode(null); doAct(who, { a: 'nav', target: m.target, to: n }); return;
  }
  if (m.kind === 'config1') { const opts = E.slideOptions(st, n); if (!opts.length) { ui.toast('That tile can\'t slide'); return; } setMode({ kind: 'config2', tile: n }, `${icon('slide', 18)} Tap where it slides`); board.setHighlights([n]); board.setGhosts(opts); return; }
  if (m.kind === 'config2') { if (n === m.tile) return; setMode(null); onAction('machine'); return; }
  if (m.kind === 'compel1') { const t = st.tiles[n]; if (!t.adults && !t.hatch) { ui.toast('No aliens there'); return; } const list = E.neighbors(st, n).map((x) => x.n); if (t.exp && E.DEF[n].tunnel) list.push(...E.tunnelTiles(st).filter((x) => x !== n)); setMode({ kind: 'compel2', from: n }, `${icon('magnet', 18)} Tap where they go`); board.setHighlights([...new Set(list)], 0xc08aff); return; }
  if (m.kind === 'compel2') { setMode(null); doAct(who, { a: 'compel', from: m.from, to: n }); return; }
  if (m.kind === 'destruct') { setMode(null); const d = st.tiles[n]; sheet(`<div class="shead">${icon('bomb', 30)}<b>Blow up this tile?</b></div><p>${d.exp ? '#' + n + ' ' + KIND_TEXT[tileKind(E.DEF[n])][0] : 'Unexplored tile'} and everything on it. If it hides a glow gem, you lose.</p>`, [{ ic: 'bomb', label: 'Blast', primary: true, fn: () => doAct(who, { a: 'destruct', tile: n }) }]); return; }
  if (m.kind === 'jet') { const p = m.p; const partner = E.other(p); setMode(null); if (st.heroes[partner].at === st.heroes[p].at) { askBring('rocket', `Bring ${heroName(partner)}?`, 'Bring', 'Fly alone', (b) => doAct(p, { a: 'jet', card: m.card, to: n, bring: b ? partner : undefined })); return; } doAct(p, { a: 'jet', card: m.card, to: n }); return; }
  if (m.kind === 'boom') { setMode(null); doAct(m.p, { a: 'boom', card: m.card, tile: n }); return; }
  if (m.kind === 'flee') { const pd = st.pending; if (!pd.opts.includes(n)) { ui.toast('Pick a glowing tile'); return; } setMode(null); doAct(m.p, { a: 'flee', to: n }); return; }
  if (m.kind === 'fleejet') { setMode(null); doAct(m.p, { a: 'fleejet', card: m.card, to: n }); return; }
}

// ---------- acting + network ----------
function doAct(who, A) {
  const r = E.act(st, who, A);
  if (!r.ok) { ui.toast(r.err); audio.miss(); return; }
  const turnAction = st.phase === 'act' && who === st.turn && !['pass', 'end'].includes(A.a);
  if (turnAction) undoStack.push(st);
  const reveals = ['explore', 'destruct', 'boom'].includes(A.a); // undo must not let you peek at a hidden tile
  if (reveals || A.a === 'end' || r.st.over || !turnAction) undoStack = [];
  commit(r.st);
}
async function commit(next, isUndo = false, quiet = false) {
  const base = st.v;
  next = { ...next, v: base + 1 };
  if (isUndo) next.ev = [{ t: 'undo' }];
  if (room.online) {
    try { const rv = await room.get('st/v'); if (rv !== base) { if (!quiet) ui.toast('Board changed — look again'); undoStack = []; return; } } catch (e) { if (!quiet) ui.toast('No connection'); return; }
  }
  lastWrite = next.v;
  show(next);
  room.put('st', { v: next.v, j: JSON.stringify(next) }).catch(() => ui.toast('Not saved — check connection'));
}
function sendPing(n) { if (room.online && st) room.patch('ping', { [me]: { n, at: Date.now() } }).catch(() => {}); }

// ---------- rendering a new state (with juice) ----------
async function show(next) {
  if (!next || (st && next.v <= shownV && next.g === st.g)) return;
  const prev = st; const step = prev && next.v === shownV + 1;
  if (prev && next.v !== lastWrite && undoStack.length) undoStack = []; // someone else wrote
  st = next; shownV = next.v; document.body.classList.remove('pre');
  if (!prev || next.g !== prev.g) { lastHp = {}; lastPips = []; }
  const evs = step ? next.ev || [] : [];
  const why = {}; for (const e of evs) if (e.t === 'gone') why[e.n] = e.why;
  const crawls = evs.filter((e) => e.t === 'crawl');
  const card = evs.find((e) => e.t === 'card');
  if (card) showCard(card.id);
  if (crawls.length) { crawls.forEach((e) => board.fx.crawl(e.from, e.to, e.a, e.h)); audio.pew(); await board.wait(0.5); if (st !== next) return; }
  board.sync(next, { why });
  refresh();
  let stingMine = false, winP = null;
  for (const e of evs) {
    if (e.t === 'sting') { board.fx.sting(e.who, e.n, e.k); audio.hit(); if (solo || e.who === me) stingMine = true; board.fx.flash('#ff2030', 0.35); }
    if (e.t === 'immune') board.fx.floatText(e.n, '0', '#9fffb0');
    if (e.t === 'web') { board.fx.webSpin(e.a, e.b); audio.miss(); }
    if (e.t === 'zap') { board.fx.zap(e.n); audio.alarm(); }
    if (e.t === 'explore') { board.fx.flip(e.n); audio.chime(); if (E.DEF[e.n].crystal === 'lit') { setTimeout(() => { board.fx.crystalPop(e.n); audio.win(); }, 380); ui.banner('Glow gem!', 'good', 'crystal', 1100); } else if (e.got.length) ui.banner('Gear!', '', 'gear', 1100); }
    if (e.t === 'spawn' || e.t === 'hatch' || e.t === 'grow' || e.t === 'emerge') { const p = board.tilePos(e.n); if (p) board.fx.puffAt(p, e.t === 'spawn' ? [1, 0.5, 0.2] : e.t === 'hatch' ? [0.3, 1, 0.9] : [0.6, 0.4, 1], 14); }
    if (e.t === 'gone') { audio.boom(); if (e.lit) ui.banner('A glow gem was lost', 'bad', 'crystalx', 1800); }
    if (e.t === 'collapsed') audio.sink();
    if (e.t === 'rise') { ui.banner('Danger up', 'bad', 'alert', 1200); audio.alarm(); $('#sThreat').classList.add('bump'); setTimeout(() => $('#sThreat').classList.remove('bump'), 600); }
    if (e.t === 'heal') board.fx.floatText(st.heroes[e.target].at, '+', '#7dffa0');
    if (e.t === 'remove' || e.t === 'clearbugs' || e.t === 'clearwebs' || e.t === 'herd') { const p = board.tilePos(e.n ?? e.to); if (p) board.fx.puffAt(p, [1, 0.95, 0.7], 14); audio.click(); }
    if (e.t === 'move' && e.jet) audio.pew();
    if (e.t === 'turn' && !st.over) { const mine = solo || e.who === me; setTimeout(() => turnBanner(e.who, mine), card ? 1400 : 0); if (mine) { audio.chime(); ui.vibrate(30); } setTimeout(hideCard, card ? 1500 : 0); }
    if (e.t === 'collapsing') { ui.banner('Tile falling!', 'bad', 'arrowup', 1500); audio.alarm(); }
    if (e.t === 'pass') ui.toast('Gear handed over');
    if (e.t === 'win') { winP = board.fx.portalWin(e.n); audio.win(); }
    if (e.t === 'lose') audio.lose();
  }
  if (stingMine) ui.vibrate([60, 40, 90]);
  setMode(null);
  if (st.over && !endShown) { endShown = true; if (st.over.win) (winP || Promise.resolve()).then(() => setTimeout(endScreen, 700)); else setTimeout(endScreen, 1600); return; } // the escape plays out first, then the card
  pendingUi(); drive();
}
function showCard(id) {
  const c = E.TCARD[id]; const [ic, name, text] = CARD_UI[c.kind]; const tc = $('#tcard');
  tc.className = 'tcard ' + c.kind; void tc.offsetWidth; // restart the flip
  tc.innerHTML = `<div class="tci">${icon(ic, 34)}${c.color !== undefined ? symSvg(c.color, 30) : ''}</div><b>${name}</b><em>${st.threat.left ? st.threat.left + ' more' : 'last'}</em><span>${text}</span>`;
  requestAnimationFrame(() => tc.classList.add('show'));
  const big = c.kind === 'rise' || c.kind === 'riseshuffle' || c.kind === 'collapse';
  setTimeout(() => { board.fx.shake(big ? 0.5 : 0.28); audio.click(); if (big) board.fx.flash('#ff4a20', 0.25); }, 330); // lands with a thump
}
function turnBanner(who, mine) {
  const r = st.heroes[who]?.role; if (!r) return;
  const old = $('#tbanner'); if (old) old.remove();
  const b = el(`<div class="tbanner ${mine ? 'mine' : 'theirs'}" id="tbanner" style="--hc:${E.ROLES[r].color}"><span class="rolei" style="background:${E.ROLES[r].color}">${icon(ROLE_ICON[r], 38)}</span><div><b>${solo ? heroName(who) : mine ? 'YOUR TURN' : 'PARTNER'}</b><i>${solo ? 'your turn' : heroName(who)}</i></div>${icon(mine ? 'star' : 'hourglass', 34)}</div>`);
  document.body.append(b); setTimeout(() => b.remove(), 1500);
}
function hideCard() { $('#tcard').classList.remove('show'); }
function pendingUi() {
  if (st.phase !== 'pending' || !st.pending) return;
  const pd = st.pending; const p = pd.who[0];
  if (!(solo || pd.who.includes(me))) { ui.toast(heroName(p) + ' is picking where to jump'); return; }
  const mover = solo ? p : me;
  if (pd.opts.length) { setMode({ kind: 'flee', p: mover }, `${icon('arrowup', 18)} ${heroName(mover)}: jump to a glowing tile!`); board.setHighlights(pd.opts, 0xff8040); }
  else { const holder = pd.who.find((q) => st.heroes[q].eq.some((c) => c.startsWith('jet'))); const card = st.heroes[holder].eq.find((c) => c.startsWith('jet')); setMode({ kind: 'fleejet', p: holder, card }, `${icon('rocket', 18)} Nothing next to you — Jet to any tile`); board.setHighlights(Object.keys(st.tiles).map(Number).filter((n) => n !== pd.tile), 0xff8040); }
}
// The turn player's phone draws threat cards one at a time.
function drive() {
  if (st.phase !== 'threat' || st.over) return;
  if (!(solo || st.turn === me)) { // backup: if the turn player's phone drops mid-phase, the partner carries on
    const v = st.v; setTimeout(() => { if (st && st.v === v && st.phase === 'threat' && !st.over) commit(E.threatStep(st).st, false, true); }, 6000); return;
  }
  if (drivingV === st.v) return; drivingV = st.v;
  const v = st.v;
  setTimeout(() => {
    if (!st || st.v !== v || st.phase !== 'threat') return;
    const r = E.threatStep(st); commit(r.st);
  }, (st.ev?.some((e) => e.t === 'card') ? 1700 : 700) * (TEST.fast ? 0.5 : 1));
}
function endScreen() {
  hideCard();
  const s = st; const res = s.over.win ? 'win' : 'lose';
  const explored = Object.values(s.tiles).filter((t) => t.exp).length;
  const end = showEnd({ result: res, why: s.over.win ? 'Everyone stepped through the portal' : LOSE_WHY[s.over.why], stats: [{ icon: 'hourglass', value: s.turnNo, label: 'turns' }, { icon: 'flip', value: explored, label: 'explored' }, { icon: 'alert', value: E.threatRate(s) === 'burst' ? '!' : E.threatRate(s), label: 'danger' }],
    onHome: () => { location.href = '../'; }, onRematch: () => { if (solo) { end.close(); startSolo(); } else voteRematch(room, me, game); } });
  endCard = end;
}

// ---------- setup ----------
function setupScreen() {
  return new Promise((resolve) => {
    let diff = 0, first = me;
    const scr = el(`<div class="screen"><div class="title">Set up</div>
      <div class="sub">${icon('alert', 20)} Difficulty</div><div class="row wrap" id="dif"></div>
      ${solo ? '' : `<div class="sub">${icon('star', 20)} Who touched a tree last?</div><div class="row" id="tree"><button class="btn sel" data-p="${me}">${icon('user')}Me</button><button class="btn" data-p="${E.other(me)}">${icon('users')}Partner</button></div>`}
      <button class="btn primary pulse" id="go">${icon('check')}Start</button><div class="fannote">${FAN_NOTE}</div></div>`);
    E.DIFFS.forEach((d, i) => { const b = el(`<button class="btn ${i === 0 ? 'sel' : ''}"><span class="dif">${Array.from({ length: i + 1 }, () => icon('adult', 16)).join('')}</span><span>${d}</span></button>`); b.onclick = () => { diff = i; $('#dif', scr).querySelectorAll('.btn').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); audio.click(); }; $('#dif', scr).append(b); });
    if (!solo) $('#tree', scr).querySelectorAll('.btn').forEach((b) => (b.onclick = () => { first = b.dataset.p; $('#tree', scr).querySelectorAll('.btn').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); audio.click(); }));
    $('#go', scr).onclick = () => { audio.click(); scr.remove(); resolve({ diff, first }); };
    document.body.append(scr);
  });
}
function waitScreen() { document.body.classList.add('pre'); const s = el(`<div class="screen" id="waitS"><div class="sub">${icon('users', 30)}</div><div class="title">Partner is setting up</div><div class="dots"><span></span><span></span><span></span></div><div class="fannote">${FAN_NOTE}</div></div>`); document.body.append(s); return s; }
function heroesIntro() {
  const order = solo ? ['p1', 'p2'] : [me, E.other(me)];
  sheet(`<div class="shead">${icon('users', 30)}<b>Your team</b></div>${order.map((p) => { const r = st.heroes[p].role; return `<div class="grow2"><span class="rolei" style="background:${E.ROLES[r].color}">${icon(ROLE_ICON[r], 22)}</span><div><b>${E.ROLES[r].label}${!solo && p === me ? ' (you)' : ''}</b><span>${ROLE_POWER[r][1]}</span></div></div>`; }).join('')}<p class="small">Goal: 4 glow gems around a skygate, both of you on it.</p>`);
}
async function newSetup(g) {
  document.body.classList.add('pre');
  const { diff, first } = await setupScreen();
  const seed = (TEST.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0;
  const s = E.newGame({ seed, diff, first, solo, roles: TEST.roles || null });
  s.v = (st?.v || 0) + 1; s.g = g; s.ev = [];
  endShown = false; undoStack = []; shownV = 0; st = null;
  await room.put('st', { v: s.v, j: JSON.stringify(s) });
  if (solo) { show(s); heroesIntro(); }
}
function startSolo() { endShown = false; newSetup(1); }

// ---------- boot ----------
const TEST = {};
async function main() {
  document.body.classList.add('pre'); // no half-empty HUD behind the setup screens
  const res = await lobby({ mode: 'fj', name: 'Forbidden Jungle', tagline: 'fan version · 2 players · team up to escape', audio,
    note: FAN_NOTE,
    rules: [{ icon: 'flip', label: 'Explore' }, { icon: 'crystal', label: '4 gems' }, { icon: 'portal', label: 'Skygate' }, { icon: 'adult', label: 'Survive' }] });
  room = res.room; me = res.me; solo = res.bot;
  hud = makeHud({ audio, onBack: () => { location.href = location.pathname; } }); hud.setRoom(res.code, solo);
  board = createBoard(document.getElementById('c'), { onTap });
  buildUi(); board.resize();
  let wait = null, metaSeen = false;
  room.listen((m) => {
    if (pres) pres.check(m);
    const mg = m?.meta?.g;
    if (mg && !metaSeen) { metaSeen = true; game = mg; } // first look at the room (also after a reload): adopt the game number, don't restart anything
    else if (mg && mg !== game) { game = mg; if (endCard) { endCard.close(); endCard = null; } if (me === 'p1') { st = null; newSetup(game); } else if (!wait) wait = waitScreen(); }
    maybeStartRematch(room, me, m);
    const rs = m?.st, s = rs && rs.j ? JSON.parse(rs.j) : null;
    if (s && (s.g || 1) < game) { /* still the old game's state: the new one is on its way */ }
    else if (s) {
      if (wait) { wait.remove(); wait = null; }
      if (!st || s.g !== st.g) { st = null; shownV = 0; endShown = false; undoStack = []; const intro = !solo; show(s).then(() => { if (intro) heroesIntro(); }); }
      else if (s.v > shownV) show(s);
    } else if (!solo && me === 'p2' && !wait && !st) wait = waitScreen();
    const pg = m?.ping?.[E.other(me)]; if (pg && st && Date.now() - pg.at < 15000) board.setPing(pg.n, E.ROLES[st.heroes[E.other(me)].role].color);
  });
  if (!solo) pres = presence(room, me, (on) => hud.setOnline(on));
  const cur = await room.get('st');
  if (!cur && me === 'p1') newSetup(game);
}
main();
