// Forbidden Jungle shell (adapted from Fleet Clash): HUD, presence, rematch votes, end card, banners, hints and the turn pill.
import { icon } from './icons.js';

const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const $ = (sel, root = document) => root.querySelector(sel);

// ---------- small UI helpers ----------
let bannerEl, bannerTimer, toastEl, toastTimer, hintEl;
export const ui = {
  el, $, icon,
  banner(text, kind = '', ic = null, ms = 1300) {
    if (!bannerEl) { bannerEl = el('<div class="banner"></div>'); document.body.appendChild(bannerEl); }
    bannerEl.className = 'banner ' + kind; bannerEl.innerHTML = (ic ? icon(ic, 34) : '') + '<span>' + text + '</span>';
    requestAnimationFrame(() => bannerEl.classList.add('show'));
    clearTimeout(bannerTimer); bannerTimer = setTimeout(() => bannerEl.classList.remove('show'), ms);
  },
  toast(text, ms = 2200) {
    if (!toastEl) { toastEl = el('<div class="toast"></div>'); document.body.appendChild(toastEl); }
    toastEl.textContent = text; toastEl.style.opacity = 1;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.style.opacity = 0; }, ms);
  },
  hint(text, x, y) {
    if (!hintEl) { hintEl = el('<div class="hint"></div>'); document.body.appendChild(hintEl); }
    hintEl.textContent = text; hintEl.style.left = x + 'px'; hintEl.style.top = y + 'px'; hintEl.style.display = 'block';
  },
  clearHint() { if (hintEl) hintEl.style.display = 'none'; },
  vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* not supported */ } },
};

// ---------- HUD (back · room · turn pill · mute) ----------
export function makeHud({ audio, onBack, onSave }) {
  const hud = el(`<div class="hud">
    <button class="btn lb" id="hBack" aria-label="Back">${icon('back')}<em>Back</em></button>
    <button class="btn lb" id="hSave" aria-label="Save">${icon('save')}<em>Save</em></button>
    <div class="grow"><div class="turn" id="hTurn"><span></span></div></div>
    <button class="btn lb" id="hMute" aria-label="Sound">${icon('sound')}<em>Sound</em></button></div>`);
  document.body.appendChild(hud);
  const vign = el('<div class="vign"></div>'); document.body.appendChild(vign);
  $('#hBack', hud).onclick = onBack;
  $('#hSave', hud).onclick = () => onSave && onSave();
  $('#hMute', hud).onclick = () => { audio.setMuted(!audio.muted); $('#hMute', hud).innerHTML = icon(audio.muted ? 'mute' : 'sound') + `<em>${audio.muted ? 'Muted' : 'Sound'}</em>`; $('#hMute', hud).classList.toggle('muted', audio.muted); };
  let dot = false, partnerOn = true; // the green/red dot (partner connected) sits inside the turn pill in online games
  const dotHtml = () => (dot ? `<i class="off-dot ${partnerOn ? '' : 'gone'}" title="Partner connected"></i>` : '');
  return {
    setOnlineGame(on) { dot = !!on; },
    setOnline(on) { partnerOn = on; const d = $('.off-dot', hud); if (d) d.classList.toggle('gone', !on); },
    // state: mine | foe | wait ; ic: icon name
    setTurn(state, text, ic) {
      const t = $('#hTurn', hud); t.className = 'turn ' + (state === 'mine' ? 'mine' : state === 'foe' ? 'foe' : '');
      t.innerHTML = dotHtml() + (ic ? icon(ic, 18) : '') + '<span>' + text + '</span>';
      vign.className = 'vign ' + (state === 'mine' ? 'mine' : state === 'foe' ? 'foe' : '');
    },
    hide(v) { hud.style.display = v ? 'none' : ''; vign.style.display = v ? 'none' : ''; },
  };
}

// (the start screen, public games and the save slot now live in ../lobby-kit/lobby.js: no room codes anywhere)

// Heartbeat so the other phone can show a red dot when you drop.
export function presence(room, me, onOther) {
  if (!room.online) { onOther(true); return () => {}; }
  const beat = () => room.patch('seen', { [me]: Date.now() }).catch(() => {});
  beat();
  const id = setInterval(beat, 8000);
  return { stop: () => clearInterval(id), check: (m) => { const o = me === 'p1' ? 'p2' : 'p1'; const t = m && m.seen && m.seen[o]; onOther(!!t && Date.now() - t < 30000); } };
}

// ---------- end card ----------
export function showEnd({ result, stats, onRematch, onHome, ...opts }) {
  const big = result === 'win' ? 'trophy' : result === 'lose' ? 'skull' : 'flag';
  const word = result === 'win' ? 'ESCAPED!' : result === 'lose' ? 'LOST' : 'DRAW';
  const scr = el(`<div class="screen clear end ${result}">
    <div class="big">${icon(big, 64)}</div>
    <div class="title">${word}</div>${opts.why ? `<div class="sub">${opts.why}</div>` : ''}
    <div class="stats">${stats.map((s) => `<div class="stat">${icon(s.icon, 20)}<b>${s.value}</b>${s.label}</div>`).join('')}</div>
    <div class="row"><button class="btn" id="eHome">${icon('home')}Home</button>
    <button class="btn primary pulse" id="eRe">${icon('repeat')}Rematch</button></div>
    <div class="sub" id="eWait" style="visibility:hidden">Waiting for partner <span class="dots"><span></span><span></span><span></span></span></div></div>`);
  document.body.appendChild(scr);
  $('#eHome', scr).onclick = onHome;
  $('#eRe', scr).onclick = () => { $('#eRe', scr).classList.add('off'); $('#eWait', scr).style.visibility = 'visible'; onRematch(); };
  return { close: () => scr.remove() };
}
export function voteRematch(room, me, g) { return room.patch('rm', { [me]: g }); }
// p1 bumps the game number once both players voted for this game.
export function maybeStartRematch(room, me, mirror) {
  const g = mirror?.meta?.g, rm = mirror?.rm || {};
  if (me === 'p1' && g && rm.p1 === g && rm.p2 === g) room.patch('meta', { g: g + 1, at: Date.now() });
}
