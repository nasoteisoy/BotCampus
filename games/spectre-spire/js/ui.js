// Menu helpers: screens, icon hydration, hunter cards, tap-for-more tips, toasts and the guide text.
import { HUNTERS, SHOP, shopPrice } from './config.js?v=10';
import { icon, ABILITY_ICON } from './icons.js?v=10';

export const $ = (s, root = document) => root.querySelector(s);
const SCREENS = ['sMenu', 'sSetup', 'sJoin', 'sLobby', 'sPause', 'sSettings', 'sShop', 'sLift', 'sResult', 'sHelp', 'sGuide'];

export function show(id) { for (const s of SCREENS) $('#' + s).hidden = s !== id; }
export function current() { return SCREENS.find((s) => !$('#' + s).hidden) || null; }

export function settingsFieldsHTML() {
  return `
    <label><span class="sl">Mouse turn <b class="sv" data-sv="sensMouse"></b></span>
      <input type="range" data-set="sensMouse" min="0.2" max="2.5" step="0.05" aria-label="Mouse turn speed"></label>
    <label><span class="sl">Touch turn <b class="sv" data-sv="sensTouch"></b></span>
      <input type="range" data-set="sensTouch" min="0.2" max="4" step="0.05" aria-label="Touch turn speed"></label>
    <label><span class="sl">Field of view <b class="sv" data-sv="fov"></b></span>
      <input type="range" data-set="fov" min="60" max="110" step="1" aria-label="Field of view"></label>
    <label class="tog"><input type="checkbox" data-set="joyRun"> Joystick run</label>
    <label class="tog"><input type="checkbox" data-set="invertY"> Invert look up/down</label>
    <label class="tog"><input type="checkbox" data-set="shake"> Screen shake</label>
    <label class="tog"><input type="checkbox" data-set="bob"> Head bob</label>
    <label class="tog"><input type="checkbox" data-set="sound"> Sound</label>`;
}

export function hydrateIcons(root = document.body) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits = [];
  while (walker.nextNode()) if (/ICON:\w+/.test(walker.currentNode.nodeValue)) hits.push(walker.currentNode);
  for (const n of hits) {
    const span = document.createElement('span');
    span.innerHTML = n.nodeValue.replace(/ICON:(\w+)/g, (_, k) => icon(k)).trim();
    n.replaceWith(...span.childNodes);
  }
}

let toastT = 0;
export function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, ms);
}

// ---- tap-for-more tips: info chips explain on tap, action buttons on long-press
let tipT = 0;
export function showTip(el, html) {
  const tip = $('#tip'); tip.innerHTML = html; tip.hidden = false;
  const r = el.getBoundingClientRect(), w = Math.min(320, window.innerWidth * 0.86);
  let x = r.left + r.width / 2 - w / 2; x = Math.max(8, Math.min(window.innerWidth - w - 8, x));
  tip.style.width = w + 'px'; tip.style.left = x + 'px';
  const below = r.bottom + 8, th = tip.offsetHeight;
  tip.style.top = (below + th < window.innerHeight - 8 ? below : Math.max(8, r.top - th - 8)) + 'px';
  clearTimeout(tipT); tipT = setTimeout(() => { tip.hidden = true; }, 5000);
}
export function initTips() {
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#tip')) $('#tip').hidden = true; }, true);
  for (const el of document.querySelectorAll('[data-tip]')) {
    const label = el.querySelector('span')?.textContent || '';
    const html = () => `<b>${label}</b>${el.dataset.tip}`;
    el.title = el.dataset.tip;
    if (el.id === 'bSuck') return; // Suck is held down to play, so its help lives in hints and the guide
    if (el.classList.contains('abtn') || el.classList.contains('guide') || el.classList.contains('tbtn')) {
      let t = 0;
      el.addEventListener('pointerdown', () => { t = setTimeout(() => showTip(el, html()), 550); });
      const cancel = () => clearTimeout(t);
      el.addEventListener('pointerup', cancel); el.addEventListener('pointercancel', cancel); el.addEventListener('pointerleave', cancel);
    } else el.addEventListener('click', () => showTip(el, html()));
  }
}

// ---- hunter cards
export function renderHunters(box, { selected, taken = new Set(), onPick, compact = false }) {
  box.innerHTML = HUNTERS.map((h, i) => `
    <button class="hcard ${i === selected ? 'sel' : ''} ${taken.has(i) && i !== selected ? 'taken' : ''}" data-i="${i}" style="--c:${h.css}" aria-pressed="${i === selected}">
      <span class="who"><span class="dot">${icon(ABILITY_ICON[h.ability])}</span>${h.name}</span>
      <span class="ab">${h.abilityName}</span>
      <span class="ds">${h.short}</span>
      <span class="more" data-more="${i}" aria-label="More about ${h.name}">${icon('help')}</span>
    </button>`).join('');
  box.onclick = (e) => {
    const more = e.target.closest('[data-more]');
    if (more) { const h = HUNTERS[+more.dataset.more]; showTip(more, `<b>${h.name} · ${h.abilityName}</b>${h.long}`); e.stopPropagation(); return; }
    const card = e.target.closest('.hcard'); if (!card) return;
    const i = +card.dataset.i;
    if (taken.has(i) && i !== selected) { showTip(card, `<b>${HUNTERS[i].name} is taken</b>Another hunter in the room picked ${HUNTERS[i].name}. Pick someone else.`); return; }
    onPick(i);
  };
  if (compact) box.classList.add('compact');
}

// ---- depot shop list
export function renderShop(box, { gold, up, onBuy, busy, flash }) {
  box.innerHTML = SHOP.map((s) => {
    const owned = up[s.id] || 0, price = shopPrice(s, s.id === 'heal' ? 0 : owned), maxed = owned >= s.max;
    const ownTxt = s.id === 'heal' ? '' : `<span class="own">${owned}/${s.max} owned</span>`;
    const just = flash === s.id;
    const cls = just ? 'got' : maxed ? 'maxed' : gold < price ? 'need' : '';
    const label = just ? 'Bought!' : maxed ? 'Maxed' : gold < price ? 'Need $' + price : 'Buy $' + price;
    return `<div class="sitem">${icon(s.icon)}<b>${s.name}</b><span class="ds">${s.desc} ${ownTxt}</span>
      <button data-buy="${s.id}" class="${cls}" ${maxed || gold < price || busy || just ? 'disabled' : ''}>${label}</button></div>`;
  }).join('');
  box.onclick = (e) => { const b = e.target.closest('[data-buy]'); if (b && !b.disabled) onBuy(b.dataset.buy); };
}

export function helpHTML() {
  const hunters = HUNTERS.map((h) => `<li><b style="color:${h.css}">${h.name} · ${h.abilityName}</b>: ${h.short}.</li>`).join('');
  return `
  <h3>${icon('star')} Goal</h3>
  <ul><li>Your crew drives the van to one haunted building after another.</li>
  <li>Each level starts quiet. Creatures turn up after a while and hide. The longer you stay, the more dangerous it gets.</li>
  <li>Money comes only from creatures. Catching one puts its value straight into the team <b>bag</b>. Nothing to carry.</li>
  <li>Find a <b>pad</b>, step on it to switch it on, and stand on it to pour the bag in. When it is full, the vent takes it into the team bank.</li>
  <li>All pads done: <b>back to the van</b>, everyone still standing. Then shop at the Night Depot and drive on.</li>
  <li>The run ends if the whole crew falls. Clear the last level to win.</li></ul>
  <h3>${icon('ghost')} Creatures</h3>
  <ul><li>Your headlamp is always on. Keep it on a creature until it gets dizzy (stars), then <b>hold Suck</b>.</li>
  <li>Wisps, puffs and gold ghosts are harmless and run away. Imps, blobs, horned ghosts and brutes hit back.</li>
  <li>Horned ghosts, brutes and the Night Manager need <b>two hunters</b> sucking at once.</li>
  <li>Watch for the wind-up: an imp crouches and shakes, a brute lifts its fists, a blob swells, a ghost puffs up red. Step aside!</li></ul>
  <h3>${icon('heart')} Falling</h3>
  <ul><li>You have 3 hearts. At zero you fall and your head rolls loose.</li>
  <li>A friend standing by your head brings you back. A pad finishing its extraction brings back everyone. Bram's Mend works too.</li></ul>
  <h3>${icon('map')} Map</h3><ul><li>Tap <b>Map</b> to see rooms your crew has seen, the van, pads and fallen friends.</li></ul>
  <h3>${icon('users')} Hunters</h3><ul>${hunters}</ul>
  <h3>${icon('gear')} Controls</h3>
  <div class="keys">
    <b>Phone</b><span>Left thumb: move · Push past the outer ring to sprint · Right thumb: look · Suck, Map, Skill, Jump, Open (when close) · Hold any button for help</span>
    <span><kbd>W A S D</kbd></span><span>Move (arrow keys work too)</span>
    <span><kbd>Shift</kbd></span><span>Sprint (desktop). On a phone, drag past the outer ring around the stick. Stamina is the bar under the stick or above To a pad</span>
    <span><kbd>E</kbd></span><span>Open a closet, drawer, fridge or chest when you are next to it</span>
    <span><kbd>Mouse</kbd></span><span>Look (click the game first)</span>
    <span><kbd>Left mouse</kbd> <kbd>R</kbd></span><span>Hold to suck</span>
    <span><kbd>M</kbd> <kbd>Right mouse</kbd></span><span>Map</span>
    <span><kbd>Q</kbd> <kbd>F</kbd></span><span>Skill</span>
    <span><kbd>Space</kbd></span><span>Jump</span>
    <span><kbd>G</kbd> <kbd>Tab</kbd></span><span>Short trail to the next pad or the van</span>
    <span><kbd>Esc</kbd> <kbd>P</kbd></span><span>Pause and settings</span>
  </div>`;
}
