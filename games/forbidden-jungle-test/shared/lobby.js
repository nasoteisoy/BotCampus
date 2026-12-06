// Forbidden Jungle shell (adapted from Fleet Clash): home screen, room create/join (room codes), solo room,
// presence, rematch votes, end card, banners, hints and the turn pill.
import { icon } from './icons.js';
import { firebaseRoom, localRoom, makeCode, playerId } from './net.js';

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
export function makeHud({ audio, onBack }) {
  const hud = el(`<div class="hud">
    <button class="btn lb" id="hBack" aria-label="Back">${icon('back')}<em>Back</em></button>
    <span class="chip" id="hRoom">${icon('users', 16)}<span></span><i class="off-dot"></i></span>
    <div class="grow"><div class="turn" id="hTurn"><span></span></div></div>
    <button class="btn lb" id="hMute" aria-label="Sound">${icon('sound')}<em>Sound</em></button></div>`);
  document.body.appendChild(hud);
  const vign = el('<div class="vign"></div>'); document.body.appendChild(vign);
  $('#hBack', hud).onclick = onBack;
  $('#hMute', hud).onclick = () => { audio.setMuted(!audio.muted); $('#hMute', hud).innerHTML = icon(audio.muted ? 'mute' : 'sound') + `<em>${audio.muted ? 'Muted' : 'Sound'}</em>`; $('#hMute', hud).classList.toggle('muted', audio.muted); };
  return {
    setRoom(code, bot) { $('#hRoom span', hud).textContent = bot ? 'SOLO' : code; $('#hRoom', hud).firstElementChild.outerHTML = icon(bot ? 'user' : 'users', 16); },
    setOnline(on) { $('.off-dot', hud).classList.toggle('gone', !on); },
    // state: mine | foe | wait ; ic: icon name
    setTurn(state, text, ic) {
      const t = $('#hTurn', hud); t.className = 'turn ' + (state === 'mine' ? 'mine' : state === 'foe' ? 'foe' : '');
      t.innerHTML = (ic ? icon(ic, 18) : '') + '<span>' + text + '</span>';
      vign.className = 'vign ' + (state === 'mine' ? 'mine' : state === 'foe' ? 'foe' : '');
    },
    hide(v) { hud.style.display = v ? 'none' : ''; vign.style.display = v ? 'none' : ''; },
  };
}

// ---------- lobby ----------
export function lobby({ mode, name, tagline, rules, audio, note = '' }) {
  const pid = playerId();
  return new Promise((resolve) => {
    const scr = el('<div class="screen"></div>'); document.body.appendChild(scr);
    const done = (room, me, bot) => {
      scr.remove();
      if (!bot) history.replaceState(null, '', location.pathname + '?room=' + room.code);
      resolve({ room, me, bot, code: room.code });
    };
    const backBtn = (fn) => { const b = el(`<button class="btn lb" style="position:fixed;left:10px;top:max(8px,env(safe-area-inset-top))" aria-label="Back">${icon('back')}<em>Back</em></button>`); b.onclick = fn; return b; };
    const unlock = () => { audio.unlock(); audio.click(); };

    function home() {
      scr.innerHTML = '';
      scr.append(backBtn(() => { location.href = '../'; }));
      scr.append(el(`<div><div class="title">${name}</div><div class="sub">${tagline}</div></div>`));
      const r = el('<div class="rules"></div>');
      rules.forEach((x, i) => r.append(el(`<div class="rule">${icon(x.icon, 30)}<span>${i + 1}. ${x.label}</span></div>`)));
      scr.append(r);
      const col = el(`<div class="col">
        <button class="btn primary" id="lNew">${icon('plus')}New room</button>
        <button class="btn" id="lJoin">${icon('join')}Join room</button>
        <button class="btn" id="lBot">${icon('user')}Solo (both heroes)</button></div>`);
      scr.append(col);
      if (note) scr.append(el(`<div class="fannote">${note}</div>`));
      $('#lNew', col).onclick = () => { unlock(); create(); };
      $('#lJoin', col).onclick = () => { unlock(); joinScreen(); };
      $('#lBot', col).onclick = async () => {
        unlock();
        const room = localRoom();
        await room.put('', { meta: { mode, v: 1, g: 1, at: Date.now() }, seat: { p1: pid, p2: 'solo' } });
        done(room, 'p1', true);
      };
    }

    async function create() {
      scr.innerHTML = '<div class="dots"><span></span><span></span><span></span></div>';
      let code, room;
      try {
        for (let tries = 0; tries < 5; tries++) {
          code = makeCode(); room = firebaseRoom(code);
          const meta = await room.get('meta');
          if (!meta || Date.now() - (meta.at || 0) > 864e5) break;
        }
        await room.put('', { meta: { mode, v: 1, g: 1, at: Date.now() }, seat: { p1: pid } });
      } catch (e) { ui.toast('No connection. Try again.'); home(); return; }
      scr.innerHTML = '';
      scr.append(backBtn(() => { stop(); home(); }));
      const link = location.origin + location.pathname + '?room=' + code;
      scr.append(el(`<div class="sub">${icon('users', 28)}</div>`));
      scr.append(el(`<div class="code" id="lCode">${code}</div>`));
      scr.append(el('<div class="sub">Send this code to player 2</div>'));
      const row = el(`<div class="row"><button class="btn" id="lCopy">${icon('copy')}Copy</button><button class="btn" id="lShare">${icon('share')}Share</button></div>`);
      scr.append(row);
      scr.append(el('<div class="dots"><span></span><span></span><span></span></div>'));
      $('#lCopy', row).onclick = () => { navigator.clipboard?.writeText(link).then(() => ui.toast('Link copied'), () => ui.toast(code)); };
      $('#lShare', row).onclick = () => { if (navigator.share) navigator.share({ title: name, text: 'Join my ' + name + ' room: ' + code, url: link }).catch(() => {}); else $('#lCopy', row).click(); };
      const stop = room.listen((m) => { if (m && m.seat && m.seat.p2) { stop(); audio.chime(); done(room, 'p1', false); } });
    }

    function joinScreen(prefill = '') {
      scr.innerHTML = '';
      scr.append(backBtn(home));
      scr.append(el(`<div class="sub">${icon('join', 28)}</div>`));
      const inp = el(`<input class="codein" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="CODE" value="${prefill}">`);
      scr.append(inp);
      const go = el(`<button class="btn primary">${icon('check')}Join</button>`);
      scr.append(go);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
      go.onclick = () => { unlock(); join(inp.value.trim().toUpperCase()); };
      setTimeout(() => inp.focus(), 50);
    }

    async function join(code) {
      if (!/^[A-Z0-9]{4}$/.test(code)) { ui.toast('Code is 4 letters'); return; }
      const room = firebaseRoom(code);
      let data;
      try { data = await room.get(''); } catch (e) { ui.toast('No connection. Try again.'); return; }
      if (!data || !data.meta) { ui.toast('No room ' + code); joinScreen(code); return; }
      if (data.meta.mode !== mode) { ui.toast('That room is game ' + String(data.meta.mode).toUpperCase()); joinScreen(code); return; }
      const seat = data.seat || {};
      if (seat.p1 === pid) return done(room, 'p1', false);
      if (seat.p2 === pid) return done(room, 'p2', false);
      if (seat.p2) { ui.toast('Room is full'); home(); return; }
      await room.patch('seat', { p2: pid });
      audio.chime();
      done(room, 'p2', false);
    }

    const q = new URLSearchParams(location.search).get('room');
    if (q) join(q.toUpperCase()); else home();
  });
}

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
