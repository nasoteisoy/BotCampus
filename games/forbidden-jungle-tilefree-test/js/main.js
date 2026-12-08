// Forbidden Jungle (fan version) — phone UI, online sync and the step-by-step threat phase.
import { ui, makeHud, presence, showEnd, voteRematch, maybeStartRematch } from '../shared/lobby.js';
import { createLobby } from '../lobby-kit/lobby.js';
import { createSpaceAudio } from '../shared/sfx.js';
import { icon } from '../shared/icons.js';
import * as E from './engine.js';
import { createBoard, tileKind, KIND_ICON, SYM_COLORS, COL } from './board3d.js';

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
const SYM_NAME = ['white square', 'orange circle', 'violet star', 'teal triangle'];
const dot = (c) => `<svg width="26" height="26" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="${c}" stroke="#fff" stroke-width="1.5"/></svg>`;
const symSvg = (k, s = 18) => {
  const c = SYM_COLORS[k]; const sh = k === 0 ? '<rect x="5" y="5" width="14" height="14"/>' : k === 1 ? '<circle cx="12" cy="12" r="8"/>' : k === 2 ? '<path d="m12 2 3 7h7l-5.5 4.5 2 7.5-6.5-4.5L5.5 21l2-7.5L2 9h7z"/>' : '<path d="M12 3 22 20H2z"/>';
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="${c}" stroke="#000" stroke-width="1.2">${sh}</svg>`;
};
const LOSE_WHY = { overrun: 'Out of pieces: the alien supply ran out', burst: 'Danger maxed: the meter burst', poisoned: 'Poisoned: someone ran out of health', sinkhole: 'Lost in a sinkhole', marooned: 'Stranded: a glow gem or every skygate is gone' };

// ---------- state ----------
let room, me, solo, st = null, shownV = 0, undoStack = [], lastWrite = 0, mode = null, endShown = false, drivingV = -1, hud, pres, game = 1, endCard = null;
let board; let lastPips = [], lastHp = {};
let lb, session = null, lastTouch = 0;
const actor = () => (solo ? st.turn : me);
const myTurn = () => st && st.phase === 'act' && (solo || st.turn === me);
const heroName = (p) => E.ROLES[st.heroes[p].role].label;
const heroCol = (p) => ((solo ? st.turn === p : me === p) ? COL.meCss : COL.otherCss); // blue = you (the hero you move), violet = the other one
const paintHeroes = () => board.setHeroColors({ p1: heroCol('p1'), p2: heroCol('p2') });

// ---------- DOM ----------
function buildUi() {
  document.body.append(el(`<div class="strip" id="strip"><div class="srow">
    <button class="chip threat" id="sThreat" data-learn="chip:danger" aria-label="Danger meter">${icon('alert', 18)}<b id="sRate">2</b><span class="meter" id="sMeter"></span><em>Danger</em></button>
    <button class="chip" id="sDeck" data-learn="chip:deck" aria-label="Jungle cards">${icon('cards', 18)}<em>Cards</em></button>
    <button class="chip" id="sHelp" data-learn="chip:help" aria-label="Help">${icon('book', 18)}<em>Help</em></button>
    <button class="chip" id="sLearn" aria-label="Learn mode">${icon('info', 18)}<em>Learn</em></button></div><div class="srow">
    <button class="chip" id="sEgg" data-learn="chip:eggs" aria-label="Eggs left">${icon('egg', 18)}<b></b><em>Eggs</em></button>
    <button class="chip" id="sHatch" data-learn="chip:hatch" aria-label="Hatchlings left">${icon('hatch', 18)}<b></b><em>Hatch</em></button>
    <button class="chip" id="sAdult" data-learn="chip:adults" aria-label="Adults left">${icon('adult', 18)}<b></b><em>Adults</em></button>
    <button class="chip" id="sWeb" data-learn="chip:webs" aria-label="Webs left">${icon('web', 18)}<b></b><em>Webs</em></button></div></div>`));
  document.body.append(el(`<div class="prompt hide" id="prompt"><span></span><button class="btn mini" id="pX" aria-label="Cancel">${icon('x', 18)}</button></div>`));
  document.body.append(el(`<div class="panel" id="panel">
    <div class="heroes" id="heroes"></div>
    <div class="acts"><div class="apipbox" data-learn="pips"><em class="plbl">Actions</em><div class="apips" id="pips"></div></div><div class="zbox"><button class="zbtn" id="zOut" data-learn="zoom:out" aria-label="Zoom out">${icon('zoomout', 18)}<em>Out</em></button><button class="chip zoomb" id="sZoom" data-learn="chip:zoom" aria-label="Zoom">${icon('zoomin', 20)}<em>Zoom</em></button><button class="zbtn" id="zIn" data-learn="zoom:in" aria-label="Zoom in">${icon('zoomin', 18)}<em>In</em></button></div><div class="vbox"><button class="zbtn" id="zLeft" data-learn="view:left" aria-label="Turn left">${icon('rotate', 18)}<em>Turn left</em></button><button class="zbtn" id="zRight" data-learn="view:right" aria-label="Turn right">${icon('rotate', 18)}<em>Turn right</em></button><button class="zbtn" id="zReset" data-learn="view:reset" aria-label="Reset view">${icon('compass', 18)}<em>Reset view</em></button></div><div class="who" id="who"></div></div>
    <div class="abar" id="bar">
      <button class="act" data-a="move" data-learn="act:move">${icon('boot', 22)}<span>Move</span></button>
      <button class="act" data-a="remove" data-learn="act:remove">${icon('hand', 22)}<span>Remove</span></button>
      <button class="act" data-a="explore" data-learn="act:explore">${icon('flip', 22)}<span>Explore</span></button>
      <button class="act" data-a="machine" data-learn="act:machine">${icon('cog', 22)}<span>Machine</span></button>
      <button class="act" data-a="power" data-learn="act:power">${icon('star', 22)}<span>Power</span></button>
      <button class="act" data-a="undo" data-learn="act:undo">${icon('undo', 22)}<span>Undo</span></button>
      <button class="act end" data-a="end" data-learn="act:end">${icon('hourglass', 22)}<span>End</span></button>
    </div></div>`));
  document.body.append(el('<div class="tcard hide" id="tcard"></div>'));
  $('#pX').onclick = () => { if (learnMode) setLearnMode(false); else setMode(null); };
  $('#sLearn').onclick = () => { audio.click(); setLearnMode(!learnMode); };
  $('#bar').onclick = (e) => { const b = e.target.closest('.act'); if (b) { audio.click(); onAction(b.dataset.a); } };
  $('#sHelp').onclick = guide;
  $('#sDeck').onclick = deckSheet;
  $('#sZoom').onclick = () => { audio.click(); zoomTouched = true; setZoomUi(!board.zoomed); if (board.zoomed) ui.toast('Pinch, scroll or drag to look around', 1800); };
  $('#zIn').onclick = () => { audio.click(); zoomTouched = true; board.bumpZoom(1); };
  $('#zOut').onclick = () => { audio.click(); zoomTouched = true; board.bumpZoom(-1); };
  $('#zLeft').onclick = () => { audio.click(); board.turnBy(Math.PI / 4); };
  $('#zRight').onclick = () => { audio.click(); board.turnBy(-Math.PI / 4); };
  $('#zReset').onclick = () => { audio.click(); board.resetView(); };
  $('#sThreat').onclick = () => showLearn('chip:danger');
  for (const id of ['sEgg', 'sHatch', 'sAdult', 'sWeb']) $('#' + id).onclick = () => showLearn($('#' + id).dataset.learn);
  const ro = () => {
    const panelH = innerHeight - $('#panel').getBoundingClientRect().top;
    document.documentElement.style.setProperty('--panelH', panelH + 'px');
    const land = matchMedia('(orientation: landscape)').matches;
    document.documentElement.style.setProperty('--stripB', $('#strip').getBoundingClientRect().bottom + 'px'); document.documentElement.style.setProperty('--panelW', $('#panel').offsetWidth + 'px');
    if (board) board.setInsets($('#strip').getBoundingClientRect().bottom + (land ? 6 : 8), land ? 8 : panelH + 6, land ? $('#panel').offsetWidth : 0);
  };
  addEventListener('resize', () => setTimeout(ro, 50)); setTimeout(ro, 60);
  if (window.ResizeObserver) new ResizeObserver(ro).observe($('#panel'));
}

// ---------- tap-to-learn cards (picture, one plain sentence, for/against you, read aloud) ----------
// Never blocks play: no backdrop, a tap that makes a move still moves. Open one by tapping non-action things, by long-pressing anything
// (tile, hero, button), or by turning on Learn mode (the Learn chip) and tapping.
let learnMode = false, learnEl = null, holdSwallow = 0, zoomTouched = false;
const speakOK = typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined';
const FXLBL = { good: 'For you', bad: 'Against you', goal: 'Goal', info: 'Note' };
function speakText(t) { if (!speakOK) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.rate = 0.95; speechSynthesis.speak(u); } catch (e) { /* no voice on this device */ } }
function closeLearn() { if (learnEl) { learnEl.remove(); learnEl = null; if (speakOK) try { speechSynthesis.cancel(); } catch (e) { /* ignore */ } } }
function learn({ ic, pic, title, text, fx = [], tone = '', extra = '', buttons = [], cat = '' }) {
  closeLearn();
  const say = `${title}. ${text} ${fx.map(([k, t]) => FXLBL[k] + ': ' + t).join(' ')}`.replace(/<[^>]*>/g, '');
  learnEl = el(`<div class="lcard ${tone}${cat ? ' cat-' + cat : ''}" role="dialog" aria-label="${title}">
    <div class="lpic">${pic ? `<img src="${pic}" alt="">` : icon(ic, 40)}</div>
    <div class="lbody"><b>${title}</b><p>${text}</p>${extra}${fx.map(([k, t]) => `<div class="lfx ${k}"><i>${FXLBL[k]}</i><span>${t}</span></div>`).join('')}</div>
    <div class="lside">${speakOK ? `<button class="lsay" aria-label="Read aloud">${icon('sound', 22)}<em>Listen</em></button>` : ''}<button class="lx" aria-label="Close">${icon('x', 22)}<em>Close</em></button></div>
    ${buttons.length ? '<div class="lbtns"></div>' : ''}</div>`);
  const opened = performance.now(); const fresh = () => performance.now() - opened < 300; // ignore the follow-up "ghost click" under the finger
  const sayB = $('.lsay', learnEl); if (sayB) sayB.onclick = () => { if (!fresh()) speakText(say); };
  $('.lx', learnEl).onclick = () => { if (!fresh()) closeLearn(); };
  const row = $('.lbtns', learnEl);
  for (const b of buttons) { const x = el(`<button class="btn ${b.primary ? 'primary' : ''}">${icon(b.ic, 20)}${b.label}</button>`); x.onclick = () => { if (fresh()) return; audio.click(); closeLearn(); b.fn(); }; row.append(x); }
  document.body.append(learnEl);
}
function setLearnMode(on) {
  learnMode = on; $('#sLearn').classList.toggle('on', on); closeLearn();
  if (on) { setMode(null); const p = $('#prompt'); p.classList.remove('hide'); $('span', p).innerHTML = `${icon('info', 18)} Tap anything to learn`; }
  else { $('#prompt').classList.add('hide'); if (!mode) idleMarkers(); }
}
function paintZoom() {
  const on = board.zoomed;
  $('#sZoom').innerHTML = icon(on ? 'zoomout' : 'zoomin', 20) + `<em>${on ? 'Whole map' : 'Zoom'}</em>`;
  $('#sZoom').classList.toggle('on', on);
  const out = $('#zOut'), inn = $('#zIn');
  if (out) out.disabled = board.zoomK <= 1.02; if (inn) inn.disabled = board.zoomK >= 3.19;
}
function setZoomUi(on) { board.setZoom(on); paintZoom(); }
const learnKeyOf = (t) => (t && t.closest ? t.closest('[data-learn]')?.dataset.learn : null) || null;
function installLearnInput() {
  let lpT = 0, lp0 = null;
  document.addEventListener('pointerdown', (e) => {
    clearTimeout(lpT);
    if (learnEl && !learnMode && !learnEl.contains(e.target)) closeLearn(); // any tap elsewhere closes it, and that tap still plays
    const k = learnKeyOf(e.target); if (!k || e.target.closest('.lcard')) return;
    lp0 = { x: e.clientX, y: e.clientY }; lpT = setTimeout(() => { holdSwallow = performance.now() + 900; showLearn(k); }, 480);
  }, true);
  document.addEventListener('pointermove', (e) => { if (lp0 && Math.hypot(e.clientX - lp0.x, e.clientY - lp0.y) > 10) clearTimeout(lpT); }, true);
  for (const ev of ['pointerup', 'pointercancel']) document.addEventListener(ev, () => clearTimeout(lpT), true);
  document.addEventListener('contextmenu', (e) => { if (learnKeyOf(e.target)) e.preventDefault(); }, true);
  document.addEventListener('click', (e) => {
    if (performance.now() < holdSwallow) { e.preventDefault(); e.stopPropagation(); return; } // the click that ends a long-press
    if (!learnMode) return;
    const k = learnKeyOf(e.target); if (k) { e.preventDefault(); e.stopPropagation(); showLearn(k); }
  }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeLearn(); if (learnMode) setLearnMode(false); } });
}

const TILE_LEARN = {
  config: ['Slides one tile through empty space.', [['good', 'Re-route the map and cut aliens off.']]],
  compel: ['Pushes aliens onto a nearby tile.', [['good', 'Shove aliens away from your hero.']]],
  destruct: ['Blows up a tile and all that is on it.', [['good', 'Wipes out a tile full of aliens.'], ['bad', 'Blasting a tile that hides a glow gem loses the game.']]],
  portal: ['The way out of the jungle.', [['goal', 'Power it with 4 glow gems, then both heroes press Escape.']]],
  workshop: ['A shed full of gear.', [['good', 'Exploring it gives 2 gear cards.']]],
  electrifier: ['A tile that shocks aliens.', [['good', 'Any alien that walks in is zapped.']]],
  nest: ['Where eggs appear.', [['bad', 'Eggs show up here when jungle cards say so.']]],
  tunnel: ['A hole that links to other burrows.', [['good', 'Walk burrow to burrow for 1 action.'], ['bad', 'Hatchlings crawl out of here.']]],
  crystal: ['A glowing gem.', [['goal', 'You need 4 touching a skygate to escape.']]],
  broken: ['A dead gem.', [['bad', 'It can never power a skygate.']]],
  landing: ['Where you crashed.', [['good', 'Both heroes start here.'], ['bad', 'Lowest number: it sinks first.']]],
};
const ACT_LEARN = {
  move: ['boot', 'Move', 'Walk to a glowing tile next to you.', [['good', 'Costs 1 action. Webs block the way.']]],
  remove: ['hand', 'Remove', 'Take one alien or web off your tile.', [['good', 'Costs 1 action. Aliens left alone will sting you.']]],
  explore: ['flip', 'Explore', 'Flip your tile to see what it is.', [['good', 'Finds gems and gear. Your tile must be empty.']]],
  undo: ['undo', 'Undo', 'Take back your last action.', [['good', 'Free. Not possible after an Explore.']]],
};
// category colour families (colour only): goals = gems, Skygate, machines; safe = burrows; bugs = den; plain = the rest
function tileCat(t) {
  const d = E.DEF[t.n]; if (!t.exp && !d.landing) return d.crystal ? 'goal' : 'plain';
  const k = tileKind(d);
  if (['crystal', 'portal', 'config', 'compel', 'destruct', 'workshop', 'electrifier'].includes(k)) return 'goal';
  if (k === 'tunnel') return 'safe';
  if (k === 'nest') return 'bug';
  return 'plain';
}
function tileLearn(n) {
  const t = st.tiles[n]; if (!t) return; const d = E.DEF[n]; const kind = tileKind(d);
  let spec;
  if (t.exp) { const [one, fx] = TILE_LEARN[kind]; spec = { ic: KIND_ICON[kind], title: '#' + n + ' ' + KIND_TEXT[kind][0], text: one, fx, tone: kind === 'crystal' || kind === 'portal' ? 'goal' : kind === 'nest' || kind === 'destruct' ? 'bad' : '' }; }
  else if (d.crystal) spec = { ic: 'crystal', title: 'Gem tile', text: 'A gem may be hiding here.', fx: [['goal', 'Explore it to see if the gem is lit or dead.']], tone: 'goal' };
  else spec = { ic: 'eye', title: 'Unexplored jungle', text: 'You have not looked at this tile yet.', fx: [['good', 'Stand here with nothing on it and Explore.']] };
  spec.pic = board.tileImage(n);
  spec.cat = tileCat(t);
  const pieces = [['adults', 'adult', 'Adults'], ['hatch', 'hatch', 'Hatchlings'], ['eggs', 'egg', 'Eggs']].filter(([k]) => t[k]).map(([k, ic, nm]) => `<span class="pc">${icon(ic, 18)}<b>${t[k]}</b>${nm}</span>`);
  const wb = E.tileWebTotal(st, n); if (wb) pieces.push(`<span class="pc">${icon('web', 18)}<b>${wb}</b>Webs</span>`);
  const heroes = E.heroesOn(st, n).map((p) => `<span class="pc hero" style="--hc:${heroCol(p)}">${icon(ROLE_ICON[st.heroes[p].role], 18)}${heroName(p)}</span>`);
  const portal = t.exp && d.machine === 'portal' ? `<div class="pcs"><span class="pc gold">${icon('crystal', 18)}<b>${E.litAround(st, n)}/4</b>Glow gems touching</span></div>` : '';
  const extras = t.exp ? [d.nest && kind !== 'nest' ? `<span class="pc">${icon('nest', 18)}Den</span>` : '', d.tunnel && kind !== 'tunnel' ? `<span class="pc">${icon('tunnel', 18)}Burrow</span>` : ''].filter(Boolean) : [];
  const arrows = ['↑', '→', '↓', '←'];
  const syms = [0, 1, 2, 3].map((k) => `<span class="pc">${arrows[k]}${symSvg(E.sideColor(st, n, k), 16)}</span>`).join('');
  spec.extra = portal + ((pieces.length || heroes.length || extras.length) ? `<div class="pcs">${[...heroes, ...pieces, ...extras].join('')}</div>` : '') + `<div class="pcs syms"><em>Edges</em>${syms}</div>`;
  learn(spec);
}
function heroLearn(id) {
  const h = st.heroes[id]; if (!h) return; const r = h.role; const mx = E.maxHp(h);
  const you = !solo && id === me; const mine = solo ? st.turn === id : id === me;
  const items = h.eq.map((c) => EQ[c.replace(/\d+$/, '')][1]);
  const fx = [];
  if (mine) fx.push(['good', you || !solo ? 'This is you.' : 'This is the hero you are moving.']);
  fx.push(['good', 'Special power: ' + ROLE_POWER[r][0] + '.']);
  if (mx) fx.push([h.hp <= 1 ? 'bad' : 'info', 'Health ' + h.hp + ' of ' + mx + '. At 0 you lose.']);
  else fx.push(['good', 'Brewers cannot be stung.']);
  if (items.length) fx.push(['goal', 'Carrying: ' + items.join(', ') + '.']);
  else fx.push(['info', 'Carrying no special item.']);
  learn({ ic: ROLE_ICON[r], title: E.ROLES[r].label + (you ? ' (you)' : ''), text: ROLE_POWER[r][1], fx, tone: mine ? '' : '', cat: 'hero' });
}
function webLearn(key, n) {
  const k = key || ''; const [a, b] = k.split('~').map(Number); const v = st.webs[k] || 1;
  learn({ ic: 'web', pic: board.webImage(), title: 'Web' + (v > 1 ? ' x' + v : ''), text: 'A sticky web stretched across the gap between two tiles.',
    fx: [['bad', 'A Move cannot cross it, so it blocks that way. Webs left in the jungle also bring you closer to losing.'], ['good', 'Stand on a side of it and Remove it (1 action), or the Brewer can unweb the whole tile.'], ['info', (a && b ? 'Between tile #' + a + ' and #' + b + '. ' : '') + v + ' web' + (v > 1 ? 's' : '') + ' here.']], tone: 'bad', cat: 'blocker' });
}
function bugLearn(kind, n) {
  const t = n ? st.tiles[n] : null; const count = t ? t[kind] : 0;
  const info = {
    adults: { ic: 'adult', title: 'Adult', text: 'A grown alien. It crawls, spins webs and stings heroes.', fx: [['bad', 'After they crawl, adults sting anyone on their tile.']] },
    hatch: { ic: 'hatch', title: 'Hatchling', text: 'A young alien. It crawls, then grows into an adult.', fx: [['bad', 'A Grow card turns every hatchling into an adult.']] },
    eggs: { ic: 'egg', title: 'Egg', text: 'An alien egg. It hatches into a hatchling.', fx: [['bad', 'A Hatch card turns every egg into a hatchling.']] },
  };
  const spec = info[kind]; if (!spec) return;
  if (count) spec.fx = spec.fx.concat([['info', count + ' on this tile.']]);
  learn({ ...spec, tone: 'bad', cat: 'bug' });
}
function showLearn(key) {
  if (!st) return; const [kind, id] = key.split(':');
  if (kind === 'act') {
    if (id === 'machine') { const h = st.heroes[actor()]; const m = E.machineOf(st, h?.at); return m ? tileLearn(h.at) : learn({ ic: 'cog', title: 'Machine', text: 'Use the machine on your tile.', fx: [['info', 'Your tile has no machine right now.']] }); }
    if (id === 'power') { const r = st.heroes[actor()].role; return learn({ ic: ROLE_ICON[r], title: E.ROLES[r].label + ' · ' + ROLE_POWER[r][0], text: ROLE_POWER[r][1], fx: [['good', 'This is your hero\'s special power.']] }); }
    if (id === 'end') return learn({ ic: 'hourglass', title: 'End turn', text: 'Finish your turn so the jungle moves.', fx: [['bad', `The jungle draws ${E.threatRate(st)} cards: aliens crawl, sting and spread.`]], tone: 'bad' });
    const [ic, title, text, fx] = ACT_LEARN[id]; return learn({ ic, title, text, fx });
  }
  if (kind === 'chip') {
    const sup = { eggs: ['egg', 'Eggs', 'eggs'], hatch: ['hatch', 'Hatchlings', 'hatch'], adults: ['adult', 'Adults', 'adults'], webs: ['web', 'Webs', 'webs'] };
    if (sup[id]) { const [ic, nm, k] = sup[id]; const left = E.supplyLeft(st, k); return learn({ ic, title: nm + ': ' + left + ' left', text: `${nm} still in the box, out of ${E.SUPPLY[k]}.`, fx: [['bad', 'If the game needs one and none are left, you lose.']], tone: left <= 3 ? 'bad' : '', cat: id === 'webs' ? 'blocker' : 'bug' }); }
    if (id === 'danger') return learn({ ic: 'alert', title: 'Danger meter', text: 'The higher it climbs, the more jungle cards you face each turn.', fx: [['bad', `Now ${E.threatRate(st)} cards a turn. ${E.LADDER.length - 1 - st.rate} more rises and you lose.`]], tone: 'bad' });
    if (id === 'deck') return learn({ ic: 'cards', title: 'Jungle cards', text: 'The pile the jungle draws from after every turn.', fx: [['info', `${st.threat.draw.length} cards left in the pile.`]], buttons: [{ ic: 'cards', label: 'See used', fn: deckSheet }] });
    if (id === 'help' || id === 'guide') return learn({ ic: 'book', title: 'Help', text: 'Every rule, with pictures.', fx: [['good', 'Open it any time.']], buttons: [{ ic: 'book', label: 'Open help', primary: true, fn: guide }] });
    if (id === 'zoom') return learn({ ic: 'zoomin', title: 'Zoom', text: 'Get a closer look, or see the whole map.', fx: [['good', 'Pinch, use the mouse wheel, or tap In and Out. Drag to look around when zoomed in. The Zoom chip jumps in or resets to the whole map.']] });
  }
  if (kind === 'hud' && id === 'save') return learn({ ic: 'save', title: 'Save', text: solo ? 'Keep this game on this device.' : 'Keep this game so you can come back to it.', fx: [['good', solo ? 'It also saves by itself after every action. Pick Continue on the start screen.' : 'It also saves by itself after every action. Pick Continue on the start screen to resume.'], ...(solo ? [] : [['info', 'The dot in the turn pill is green when your partner is connected.']])] });
  if (kind === 'hud') return learn(id === 'back' ? { ic: 'back', title: 'Back', text: 'Leave this game and go home.', fx: [['info', 'Takes you to the home screen.']] } : { ic: 'sound', title: 'Sound', text: 'Turn game sounds on or off.', fx: [['info', 'Tap to switch.']] });
  if (kind === 'pips') return learn({ ic: 'star', title: 'Actions left', text: 'Each Move, Remove, Explore or power uses one.', fx: [[st.acts ? 'good' : 'bad', st.acts ? `${st.acts} left this turn.` : 'None left: tap End.']] });
  if (kind === 'zoom') return learn({ ic: id === 'out' ? 'zoomout' : 'zoomin', title: id === 'out' ? 'Zoom out' : 'Zoom in', text: id === 'out' ? 'Step back toward the whole map.' : 'Step in for a closer look.', fx: [['good', 'You can also pinch or use the mouse wheel.']] });
  if (kind === 'view') {
    if (id === 'reset') return learn({ ic: 'compass', title: 'Reset view', text: 'Turn the board back to the usual view and centre it.', fx: [['info', 'Zoom stays as it is. You can also twist with two fingers, or right-drag or press Q and E on a computer.']] });
    return learn({ ic: 'rotate', title: id === 'left' ? 'Turn left' : 'Turn right', text: 'Spin the board view by a quarter turn.', fx: [['info', 'You can also twist with two fingers, or right-drag or press Q and E on a computer.']] });
  }
  if (kind === 'hero') return heroLearn(id);
  if (kind === 'bug') return bugLearn(id, +(key.split(':')[2] || 0));
  if (kind === 'eq') { const [card, p] = [id, key.split(':')[2]]; return equipSheet(p, card); }
  if (kind === 'tile') return tileLearn(+id);
}

function learnData() { // hook up the HUD buttons for long-press / Learn mode, and open zoomed on a phone held upright
  const hb = document.getElementById('hBack'), hm = document.getElementById('hMute'); const hs = document.getElementById('hSave'); if (hs) hs.dataset.learn = 'hud:save'; if (hb) hb.dataset.learn = 'hud:back'; if (hm) hm.dataset.learn = 'hud:sound';
  const port = () => matchMedia('(orientation: portrait)').matches && innerWidth < 700;
  setZoomUi(port());
  board.onZoomChange(() => { zoomTouched = true; paintZoom(); });
  addEventListener('resize', () => setTimeout(() => { if (!zoomTouched && board.zoomed !== port()) setZoomUi(port()); }, 120));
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
    ${sec('Learn', [['info', 'Learn button', 'Tap Learn, then tap anything to see a card about it. Or press and hold any tile or button.'], ['users', 'Heroes', 'Tap a hero on the board or their card to see their ability again.'], ['sound', 'Listen', 'Every card can read itself out loud.']])}
    ${sec('Colours', [[dot('#4aa3ff'), 'Blue = you', 'Your hero and your turn.'], [dot('#5cf08a'), 'Green = good', 'Healing and helpful things.'], [dot('#ff5a5a'), 'Red = danger', 'Stings, sinking tiles, the danger meter.'], [dot('#ffd23f'), 'Gold = goal', 'Glow gems, the skygate, gear.']])}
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
    const hearts = max ? `<em class="hl">Health</em>` + Array.from({ length: max }, (_, i) => `<i class="hp ${i < h.hp ? 'on' : ''}">${icon('heart', 14)}</i>`).join('') : `<i class="imm">${icon('flask', 14)}immune</i>`;
    const cards = h.eq.map((c) => { const k = c.replace(/\d+$/, ''); return `<button class="eq" data-card="${c}" data-p="${p}" data-learn="eq:${c}:${p}">${icon(EQ[k][0], 16)}<span>${EQ[k][1]}</span></button>`; }).join('');
    const hc = heroCol(p); const low = max && h.hp === 1 ? 'low' : '';
    return `<div class="hero ${st.turn === p ? 'on' : ''}" data-p="${p}" data-learn="hero:${p}" style="--hc:${hc}"><button class="rolei" data-role="${p}" style="--hc:${hc}" aria-label="${r.label}">${icon(ROLE_ICON[h.role], 20)}</button>
      <div class="hinfo"><b>${r.label}${!solo && p === me ? ' <small class="you">you</small>' : ''}</b><div class="hearts ${low}">${hearts}</div></div><div class="eqs">${cards}</div></div>`;
  }).join('');
  for (const p of order) { const hp = st.heroes[p].hp; if (lastHp[p] !== undefined && hp < lastHp[p]) $('.hero[data-p=' + p + ']', $('#heroes')).classList.add('hurt'); lastHp[p] = hp; }
  board.setFocus(st.heroes[st.turn].at);
  $('#heroes').querySelectorAll('.hero').forEach((card) => { card.onclick = (e) => { if (e.target.closest('.eq')) return; showLearn('hero:' + card.dataset.p); }; });
  $('#heroes').querySelectorAll('.eq').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); equipSheet(b.dataset.p, b.dataset.card); }; });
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
  const mb = bar.querySelector('[data-a="machine"]'); const ready = m === 'portal' && can && !E.portalMissing(st, h.at).length; mb.classList.toggle('glow', ready); mb.classList.toggle('goal', ready);
}

// ---------- modes ----------
// tilefree3: with no action picked, on your turn show where the active hero can move (blue Move markers) and ring the hero's own clearing
function idleMarkers() {
  if (!st || st.over || learnMode || !myTurn() || st.phase !== 'act') { board.setHere(null); board.setHighlights([]); return; }
  const who = actor(); const tg = st.acts > 0 ? E.moveTargets(st, who) : [];
  board.setHere(st.heroes[who].at); board.setHighlights(tg, 0x4aa3ff, 'Move', 'boot');
}
function setMode(m, text) {
  mode = m; const p = $('#prompt');
  if (!m) { p.classList.add('hide'); board.setGhosts([]); idleMarkers(); return; }
  p.classList.remove('hide'); $('span', p).innerHTML = text; closeLearn();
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
    setMode({ kind: 'move', targets: tg }, `${icon('boot', 18)} Tap a glowing tile`); board.setHighlights(tg, 0x4aa3ff, 'Move', 'boot');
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
    if (m === 'config') { const list = Object.values(st.tiles).filter((x) => E.slideOptions(st, x.n).length).map((x) => x.n); setMode({ kind: 'config1' }, `${icon('slide', 18)} Tap the tile to slide`); board.setHighlights(list, 0x4aa3ff, 'Slide', 'slide'); }
    if (m === 'compel') { const list = Object.values(st.tiles).filter((x) => x.adults || x.hatch).map((x) => x.n); if (!list.length) { ui.toast('No aliens to push'); return; } setMode({ kind: 'compel1' }, `${icon('magnet', 18)} Tap the aliens to push`); board.setHighlights(list, 0xc08aff, 'Push', 'magnet'); }
    if (m === 'destruct') { const list = Object.values(st.tiles).filter((x) => !E.heroesOn(st, x.n).length).map((x) => x.n); setMode({ kind: 'destruct' }, `${icon('bomb', 18)} Tap a tile to blow up`); board.setHighlights(list, 0xff5040, 'Blow', 'bomb'); }
  }
  if (a === 'power') {
    const r = h.role;
    if (st.acts < 1 && ['navigator', 'healer', 'biologist', 'chemist'].includes(r)) { ui.toast('No actions left — tap End'); return; }
    if (r === 'explorer' || r === 'spelunker') { showLearn('act:power'); return; }
    if (r === 'biologist') doAct(who, { a: 'clearbugs' });
    if (r === 'chemist') doAct(who, { a: 'clearwebs' });
    if (r === 'healer') { const opts = E.heroesOn(st, h.at).filter((p) => E.maxHp(st.heroes[p])).map((p) => ({ ic: 'heart', label: heroName(p) + ' ' + st.heroes[p].hp + '/' + E.maxHp(st.heroes[p]), fn: () => doAct(who, { a: 'heal', target: p }) })); sheet(`<div class="shead">${icon('pulse', 30)}<b>Heal who?</b></div><p>Only someone on your tile.</p>`, opts); }
    if (r === 'navigator') { const o = E.other(who); const tg = st.heroes[o]; const list = E.reach(st, o, tg.at, tg.role === 'explorer' ? 4 : 2, true); if (!list.length) { ui.toast(heroName(o) + ' is stuck'); return; } setMode({ kind: 'nav', target: o }, `${icon('compass', 18)} Tap where ${heroName(o)} goes`); board.setHighlights(list, 0x4aa3ff, 'Send', 'compass'); }
  }
}
function equipSheet(p, card) {
  const k = card.replace(/\d+$/, ''); const [ic, name, text] = EQ[k]; const holder = st.heroes[p];
  const mine = solo || p === me; const btns = [];
  const partner = E.other(p);
  if (mine && st.phase === 'act') {
    if (k === 'throttle') btns.push({ ic: 'clock', label: 'Use', primary: true, fn: () => doAct(p, { a: 'throttle', card }) });
    if (k === 'jet') btns.push({ ic: 'rocket', label: 'Use', primary: true, fn: () => { setMode({ kind: 'jet', card, p }, `${icon('rocket', 18)} Tap where to fly`); board.setHighlights(Object.keys(st.tiles).map(Number).filter((n) => n !== holder.at), 0x4aa3ff, 'Fly', 'rocket'); } });
    if (k === 'boom') btns.push({ ic: 'bomb', label: 'Use', primary: true, fn: () => { const l = E.neighbors(st, holder.at).filter((t) => !E.heroesOn(st, t.n).length).map((t) => t.n); if (!l.length) { ui.toast('Nothing next to you to blow up'); return; } setMode({ kind: 'boom', card, p }, `${icon('bomb', 18)} Tap a tile next to you`); board.setHighlights(l, 0xff5040, 'Blow', 'bomb'); } });
  }
  if (mine && st.heroes[partner].at === holder.at && !st.over) btns.push({ ic: 'share', label: 'Give to ' + heroName(partner), fn: () => doAct(p, { a: 'pass', card, to: partner }) });
  learn({ ic, title: name, text, tone: 'goal', fx: [['good', k === 'throttle' ? 'Gives 3 extra actions on your turn.' : k === 'jet' ? 'Lets you fly anywhere, even out of a sinkhole.' : 'Clears a tile next to you.'], mine ? (st.heroes[partner].at === holder.at ? ['info', 'Your partner is here: you can give it.'] : ['info', 'Stand on the same tile to give it.']) : ['info', 'Held by ' + heroName(p) + '.']], buttons: btns, cat: 'gear' });
}
function askBring(ic, title, yes, no, go) {
  sheet(`<div class="shead">${icon(ic, 30)}<b>${title}</b></div>`, [{ ic: 'users', label: yes, primary: true, fn: () => go(true) }, { ic: 'user', label: no, fn: () => go(false) }]);
}
function onTap(hit) {
  if (!st) return;
  const wantsMove = !learnMode && (!mode || mode.kind === 'move') && myTurn() && st.phase === 'act' && st.acts > 0;
  const onMoveSpot = (n) => wantsMove && n !== undefined && E.moveTargets(st, actor()).includes(n);
  if (hit.hero && !onMoveSpot(hit.n)) { audio.click(); showLearn('hero:' + hit.hero); return; }
  if (hit.bug && !onMoveSpot(hit.n)) { audio.click(); bugLearn(hit.bug, hit.n); return; }
  if (hit.web && (!mode || learnMode)) { audio.click(); webLearn(hit.web); return; }
  if (hit.ghost) { if (mode?.kind === 'config2') { doAct(actor(), { a: 'config', tile: mode.tile, dir: hit.ghost.dir, dist: hit.ghost.dist }); setMode(null); } return; }
  const n = hit.n; const who = actor(); if (n === undefined) return;
  if (!learnMode && !mode && myTurn() && st.phase === 'act' && st.acts > 0 && E.moveTargets(st, who).includes(n)) { // tilefree3: tapping a marked Move clearing moves the hero straight away
    mode = { kind: 'move', targets: E.moveTargets(st, who) };
  }
  if (learnMode || !mode) { audio.click(); tileLearn(n); sendPing(n); return; }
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
  if (m.kind === 'config1') { const opts = E.slideOptions(st, n); if (!opts.length) { ui.toast('That tile can\'t slide'); return; } setMode({ kind: 'config2', tile: n }, `${icon('slide', 18)} Tap where it slides`); board.setHighlights([n], 0xffd23f, '', ''); board.setGhosts(opts); return; }
  if (m.kind === 'config2') { if (n === m.tile) return; setMode(null); onAction('machine'); return; }
  if (m.kind === 'compel1') { const t = st.tiles[n]; if (!t.adults && !t.hatch) { ui.toast('No aliens there'); return; } const list = E.neighbors(st, n).map((x) => x.n); if (t.exp && E.DEF[n].tunnel) list.push(...E.tunnelTiles(st).filter((x) => x !== n)); setMode({ kind: 'compel2', from: n }, `${icon('magnet', 18)} Tap where they go`); board.setHighlights([...new Set(list)], 0xc08aff, 'Push', 'magnet'); return; }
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
// ---------- save ----------
// Solo: the whole state goes to localStorage after every action (Continue on the start screen brings it back).
// Online: the state already lives in the Firebase game node after every action; Save just stamps it and keeps your Continue entry fresh.
function autosave() {
  if (!st || !lb) return;
  if (solo) { if (st.over) lb.clearSolo(); else lb.saveSolo({ ...st, ev: [] }, { turn: st.turnNo, g: st.g || 1 }); return; }
  if (Date.now() - lastTouch > 30000) { lastTouch = Date.now(); lb.touch(session.id, session.name, me); }
}
async function saveNow(manual) {
  audio.click();
  if (!st) return;
  if (solo) { const ok = !st.over && lb.saveSolo({ ...st, ev: [] }, { turn: st.turnNo, g: st.g || 1 }); ui.toast(ok ? 'Saved on this device' : st.over ? 'Game is over: nothing to save' : 'Could not save'); return; }
  try { await room.patch('meta', { at: Date.now() }); lb.touch(session.id, session.name, me); ui.toast('Saved. You can leave and come back with Continue'); } catch (e) { ui.toast('Not saved: check connection'); }
}
function sendPing(n) { if (room.online && st) room.patch('ping', { [me]: { n, at: Date.now() } }).catch(() => {}); }

// ---------- rendering a new state (with juice) ----------
async function show(next) {
  if (!next || (st && next.v <= shownV && next.g === st.g)) return;
  const prev = st; const step = prev && next.v === shownV + 1;
  if (prev && next.v !== lastWrite && undoStack.length) undoStack = []; // someone else wrote
  st = next; shownV = next.v; document.body.classList.remove('pre'); autosave();
  if (!prev || next.g !== prev.g) { lastHp = {}; lastPips = []; }
  const evs = step ? next.ev || [] : [];
  const why = {}; for (const e of evs) if (e.t === 'gone') why[e.n] = e.why;
  const crawls = evs.filter((e) => e.t === 'crawl');
  const card = evs.find((e) => e.t === 'card');
  if (card) showCard(card.id);
  if (crawls.length) { crawls.forEach((e) => board.fx.crawl(e.from, e.to, e.a, e.h)); audio.pew(); await board.wait(0.5); if (st !== next) return; }
  paintHeroes(); board.sync(next, { why, intro: !prev || next.g !== prev.g ? next.turnNo === 1 : false });
  refresh();
  let stingMine = false, winP = null;
  for (const e of evs) {
    if (e.t === 'sting') { board.fx.sting(e.who, e.n, e.k); audio.hit(); if (solo || e.who === me) stingMine = true; board.fx.flash('#ff2030', 0.35); }
    if (e.t === 'immune') board.fx.floatText(e.n, '0', '#9fffb0');
    if (e.t === 'web') { board.fx.webSpin(e.a, e.b); audio.miss(); }
    if (e.t === 'zap') { board.fx.zap(e.n); audio.alarm(); }
    if (e.t === 'explore') { board.fx.flip(e.n); audio.chime(); if (E.DEF[e.n].crystal === 'lit') { setTimeout(() => { board.fx.crystalPop(e.n); audio.win(); }, 380); ui.banner('Glow gem!', 'gold', 'crystal', 1100); } else if (e.got.length) ui.banner('Gear!', 'gold', 'gear', 1100); }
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
  const b = el(`<div class="tbanner ${mine ? 'mine' : 'theirs'}" id="tbanner" style="--hc:${heroCol(who)}"><span class="rolei" style="--hc:${heroCol(who)}">${icon(ROLE_ICON[r], 38)}</span><div><b>${solo ? heroName(who) : mine ? 'YOUR TURN' : 'PARTNER'}</b><i>${solo ? 'your turn' : heroName(who)}</i></div>${icon(mine ? 'star' : 'hourglass', 34)}</div>`);
  document.body.append(b); setTimeout(() => b.remove(), 1500);
}
function hideCard() { $('#tcard').classList.remove('show'); }
function pendingUi() {
  if (st.phase !== 'pending' || !st.pending) return;
  const pd = st.pending; const p = pd.who[0];
  if (!(solo || pd.who.includes(me))) { ui.toast(heroName(p) + ' is picking where to jump'); return; }
  const mover = solo ? p : me;
  if (pd.opts.length) { setMode({ kind: 'flee', p: mover }, `${icon('arrowup', 18)} ${heroName(mover)}: jump to a glowing tile!`); board.setHighlights(pd.opts, 0xff9a3c, 'Jump', 'arrowup'); }
  else { const holder = pd.who.find((q) => st.heroes[q].eq.some((c) => c.startsWith('jet'))); const card = st.heroes[holder].eq.find((c) => c.startsWith('jet')); setMode({ kind: 'fleejet', p: holder, card }, `${icon('rocket', 18)} Nothing next to you — Jet to any tile`); board.setHighlights(Object.keys(st.tiles).map(Number).filter((n) => n !== pd.tile), 0xff9a3c, 'Fly', 'rocket'); }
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
  hideCard(); lb.endGame(); if (solo) lb.clearSolo();
  const s = st; const res = s.over.win ? 'win' : 'lose';
  const explored = Object.values(s.tiles).filter((t) => t.exp).length;
  const end = showEnd({ result: res, why: s.over.win ? 'Everyone stepped through the portal' : LOSE_WHY[s.over.why], stats: [{ icon: 'hourglass', value: s.turnNo, label: 'turns' }, { icon: 'flip', value: explored, label: 'explored' }, { icon: 'alert', value: E.threatRate(s) === 'burst' ? '!' : E.threatRate(s), label: 'danger' }],
    onHome: () => { location.href = '../'; }, onRematch: () => { if (solo) { end.close(); startSolo(); } else voteRematch(room, me, game); } });
  endCard = end;
}

// ---------- setup ----------
function shapePreview(rows, cls = '') {
  const cols = Math.max(...rows.map((r) => r.length));
  return `<span class="shpprev ${cls}" style="--c:${cols}">${rows.map((r) => [...r.padEnd(cols, '.')].map((ch) => `<i class="${ch === '.' ? 'e' : ch === 'L' ? 'l' : ch === 'C' ? 'c' : 'j'}"></i>`).join('')).join('')}</span>`;
}
const SHAPE_TEXT = {
  diamond: ['The basic layout from the rulebook, with a hole in the middle.', 'The usual game.'],
  line: ['Our own long, narrow layout.', 'A fan-made variant, not from the rulebook.'],
  triangle: ['Our own layout that widens toward the bottom.', 'A fan-made variant, not from the rulebook.'],
  cross: ['Our own layout with four arms.', 'A fan-made variant, not from the rulebook.'],
};
function shapeLearn(k) {
  const S = E.SHAPES[k]; if (!S) return; const [text, note] = SHAPE_TEXT[k];
  learn({ ic: 'layers', pic: null, title: 'Map shape: ' + S.label, text, extra: `<div class="pcs">${shapePreview(S.rows, 'big')}</div>`, fx: [['info', note], ['info', 'Same 24 tiles: the Crash Site, 6 gem tiles and 4 skygates.']], cat: 'plain' });
  learnEl.classList.add('setupcard');
}
function setupScreen() {
  return new Promise((resolve) => {
    let diff = 0, first = me, shape = 'diamond';
    const scr = el(`<div class="screen"><div class="title">Set up</div>
      <div class="setupcols"><div class="setupcol"><div class="sub">${icon('alert', 20)} Difficulty</div><div class="row wrap" id="dif"></div></div>
      <div class="setupcol"><div class="sub">${icon('layers', 20)} Map shape</div><div class="row wrap" id="shp"></div></div></div>
      ${solo ? '' : `<div class="sub">${icon('star', 20)} Who touched a tree last?</div><div class="row" id="tree"><button class="btn sel" data-p="${me}">${icon('user')}Me</button><button class="btn" data-p="${E.other(me)}">${icon('users')}Partner</button></div>`}
      <button class="btn primary pulse" id="go">${icon('check')}Start</button><div class="fannote">${FAN_NOTE}</div></div>`);
    E.DIFFS.forEach((d, i) => { const b = el(`<button class="btn ${i === 0 ? 'sel' : ''}"><span class="dif">${Array.from({ length: i + 1 }, () => icon('adult', 16)).join('')}</span><span>${d}</span></button>`); b.onclick = () => { diff = i; $('#dif', scr).querySelectorAll('.btn').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); audio.click(); }; $('#dif', scr).append(b); });
    for (const [k, S] of Object.entries(E.SHAPES)) {
      const b = el(`<button class="btn shp ${k === shape ? 'sel' : ''}" data-shape="${k}" data-learn="shape:${k}">${shapePreview(S.rows)}<span>${S.label}</span></button>`);
      b.onclick = () => { shape = k; $('#shp', scr).querySelectorAll('.btn').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); audio.click(); shapeLearn(k); };
      $('#shp', scr).append(b);
    }
    if (!solo) $('#tree', scr).querySelectorAll('.btn').forEach((b) => (b.onclick = () => { first = b.dataset.p; $('#tree', scr).querySelectorAll('.btn').forEach((x) => x.classList.remove('sel')); b.classList.add('sel'); audio.click(); }));
    $('#go', scr).onclick = () => { audio.click(); closeLearn(); scr.remove(); resolve({ diff, first, shape }); };
    document.body.append(scr);
  });
}
function waitScreen() { document.body.classList.add('pre'); const s = el(`<div class="screen" id="waitS"><div class="sub">${icon('users', 30)}</div><div class="title">Partner is setting up</div><div class="dots"><span></span><span></span><span></span></div><div class="fannote">${FAN_NOTE}</div></div>`); document.body.append(s); return s; }
function heroesIntro() {
  const order = solo ? ['p1', 'p2'] : [me, E.other(me)];
  sheet(`<div class="shead">${icon('users', 30)}<b>Your team</b></div>${order.map((p) => { const r = st.heroes[p].role; return `<div class="grow2"><span class="rolei" style="--hc:${heroCol(p)}">${icon(ROLE_ICON[r], 22)}</span><div><b>${E.ROLES[r].label}${!solo && p === me ? ' (you)' : ''}</b><span>${ROLE_POWER[r][1]}</span></div></div>`; }).join('')}<p class="small">Goal: 4 glow gems around a skygate, both of you on it.</p>`);
}
async function newSetup(g) {
  document.body.classList.add('pre');
  const { diff, first, shape } = await setupScreen();
  const seed = (TEST.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0;
  const s = E.newGame({ seed, diff, first, solo, roles: TEST.roles || null, shape });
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
  lb = createLobby({ db: 'https://chummy-games-default-rtdb.firebaseio.com/forbiddenJungle/tilefree', gameKey: 'fj', title: 'Forbidden Jungle', tagline: 'fan version · 2 players · team up to escape',
    icon, audio, toast: ui.toast, note: FAN_NOTE, minPlayers: 2, maxPlayers: 2, saveKey: 'forbiddenJungle:save', mineKey: 'forbiddenJungle:mine', nameKey: 'forbiddenJungle:name',
    rules: [{ icon: 'flip', label: 'Explore' }, { icon: 'crystal', label: '4 gems' }, { icon: 'portal', label: 'Skygate' }, { icon: 'adult', label: 'Survive' }] });
  const res = await lb.start();
  session = res; room = res.room; me = res.me; solo = res.bot;
  hud = makeHud({ audio, onBack: () => { location.href = location.pathname; }, onSave: () => saveNow(true) }); hud.setOnlineGame(!solo);
  if (res.resume) { const r0 = res.resume; await room.patch('meta', { g: r0.g || 1 }); await room.put('st', { v: r0.v, j: JSON.stringify(r0) }); } // Continue: put the saved game back
  board = createBoard(document.getElementById('c'), { onTap, onHold: (hit) => { if (!st) return; audio.click(); if (hit.hero) showLearn('hero:' + hit.hero); else if (hit.bug) bugLearn(hit.bug, hit.n); else if (hit.web) webLearn(hit.web); else if (hit.n !== undefined) tileLearn(hit.n); } });
  board.setAudioHook(() => audio.hit());
  buildUi(); board.resize(); installLearnInput(); learnData();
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
      if (!st || s.g !== st.g) { st = null; shownV = 0; endShown = false; undoStack = []; const intro = !solo && !res.resumed; show(s).then(() => { if (intro) heroesIntro(); }); }
      else if (s.v > shownV) show(s);
    } else if (!solo && me === 'p2' && !wait && !st) wait = waitScreen();
    const pg = m?.ping?.[E.other(me)]; if (pg && st && Date.now() - pg.at < 15000) board.setPing(pg.n, heroCol(E.other(me)));
  });
  if (!solo) pres = presence(room, me, (on) => hud.setOnline(on));
  const cur = await room.get('st');
  if (!cur && me === 'p1') newSetup(game);
}
main();
