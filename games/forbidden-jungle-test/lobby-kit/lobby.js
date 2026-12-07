// lobby-kit/lobby.js — reusable start screen, public-game lobby (no room numbers) and save slot for two-or-more-player online games.
// Start screen: Continue / Play solo / New game / Public game. Public game: Host (name, optional password, players) and Open games (list + Join).
// Game nodes live at <db>/games/<id> (random id, never shown). The public list lives at <db>/lobby/<id>. Passwords are stored as SHA-256(id + ':' + password).
// See README.md for the options, what the game has to call, and the known limits.
import { firebaseRoom, localRoom, playerId } from '../shared/net.js';

const CSS = `
.lk-sec{display:flex;flex-direction:column;gap:10px;width:min(340px,92vw)}
.lk-sec .btn{flex-direction:row;gap:10px;justify-content:flex-start;padding-left:18px;font-size:17px;min-height:58px}
.lk-sec .btn small{display:block;font-size:12px;font-weight:600;opacity:.85}
.lk-sec .btn .lk-t{display:flex;flex-direction:column;align-items:flex-start;text-align:left;line-height:1.15}
.lk-h{font-size:22px;font-weight:900;color:#fff;display:flex;align-items:center;gap:8px}
.lk-f{display:flex;flex-direction:column;gap:4px;width:100%;text-align:left}
.lk-f label{font-size:12px;font-weight:800;color:#d6e6da;text-transform:uppercase;letter-spacing:.05em}
.lk-in{font:600 18px/1.2 system-ui,sans-serif;padding:12px 12px;border-radius:12px;border:2px solid var(--line,#456);background:#0b1020;color:#fff;outline:none;width:100%;box-sizing:border-box}
.lk-in:focus{border-color:#4aa3ff}
.lk-step{display:flex;align-items:center;gap:10px}.lk-step b{font-size:22px;min-width:28px;text-align:center;color:#fff}
.lk-list{display:flex;flex-direction:column;gap:8px;width:min(380px,94vw);max-height:52vh;overflow-y:auto;touch-action:pan-y}
.lk-g{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:var(--panel,#0e1426);border:2px solid var(--line,#456);text-align:left}
.lk-g .lk-gi{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.lk-g .lk-gi b{font-size:17px;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lk-g .lk-gi span{font-size:12.5px;color:#cfd8ee;font-weight:600;display:flex;gap:10px;flex-wrap:wrap;align-items:center}
.lk-g .lk-lock{color:#ffd23f;display:inline-flex;align-items:center;gap:3px}
.lk-g .btn{min-width:84px;flex-direction:row;gap:6px}
.lk-empty{color:#cfd8ee;font-size:15px;padding:18px 8px;text-align:center}
.lk-err{color:#ff8a8a;font-weight:800;min-height:20px;font-size:14px}
.lk-err.shake{animation:lkshake .35s}
@keyframes lkshake{20%{transform:translateX(-8px)}40%{transform:translateX(8px)}60%{transform:translateX(-5px)}80%{transform:translateX(5px)}}
.lk-save{display:flex;flex-direction:column;gap:4px}
.lk-note{font-size:12px;color:#aebbd0;max-width:340px;text-align:center}
.lk-h{max-width:100%;flex:none;min-width:0}
@media (orientation:landscape) and (max-height:500px){
  .lk-h{font-size:18px}
  .lk-sec{gap:6px;width:min(420px,70vw)}
  .lk-sec .btn{min-height:46px;font-size:15px}
  .lk-in{padding:7px 10px;font-size:16px}
}
`;

// ---- tiny helpers ----
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtDate = (t) => { try { return new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch (e) { return ''; } };
export const newGameId = () => 'g' + Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => (b % 36).toString(36)).join('');

// SHA-256 (WebCrypto when the page is a secure context, otherwise a small pure-JS fallback so http://LAN tests still work)
export async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  if (globalThis.crypto?.subtle) { const d = await crypto.subtle.digest('SHA-256', data); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join(''); }
  return sha256Fallback(data);
}
function sha256Fallback(bytes) {
  const K = []; const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  for (let c = 2, n = 0; n < 64; c++) { let p = true; for (let d = 2; d * d <= c; d++) if (c % d === 0) { p = false; break; } if (p) K[n++] = (Math.cbrt(c) % 1) * 4294967296 | 0; }
  const l = bytes.length, w = new Uint32Array(64); const pad = new Uint8Array(((l + 9 + 63) >> 6) << 6); pad.set(bytes); pad[l] = 0x80;
  new DataView(pad.buffer).setUint32(pad.length - 4, l * 8, false); new DataView(pad.buffer).setUint32(pad.length - 8, Math.floor(l / 536870912), false);
  const rr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < pad.length; o += 64) {
    const dv = new DataView(pad.buffer, o, 64); for (let i = 0; i < 16; i++) w[i] = dv.getUint32(i * 4, false);
    for (let i = 16; i < 64; i++) { const s0 = rr(w[i - 15], 7) ^ rr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rr(w[i - 2], 17) ^ rr(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) { const t1 = (h + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0; h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0; }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0; H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

export function createLobby(cfg) {
  const { db, gameKey = 'game', title, tagline = '', rules = [], note = '', icon, audio, toast = () => {}, minPlayers = 2, maxPlayers = 2,
    saveKey = gameKey + ':save', mineKey = gameKey + ':mine', nameKey = gameKey + ':name', listHours = 3, staleHours = 24, onBack = () => { location.href = '../'; } } = cfg;
  const GAMES = db.replace(/\/$/, '') + '/games/', LOBBY = db.replace(/\/$/, '') + '/lobby/';
  const pid = playerId();
  if (!document.getElementById('lk-css')) { const s = document.createElement('style'); s.id = 'lk-css'; s.textContent = CSS; document.head.appendChild(s); }
  const lj = async (method, path, body) => { const r = await fetch(LOBBY + path + '.json', { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) }); if (!r.ok) throw new Error('server ' + r.status); return r.json(); };
  const unlock = () => { audio?.unlock?.(); audio?.click?.(); };
  const lock = (txt = 'Password') => `<span class="lk-lock">${icon('lock', 16)}${txt}</span>`;

  // ---- save slot (solo) and "my games" pointers (online) ----
  const readJson = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const saveSolo = (snapshot, info = {}) => { try { localStorage.setItem(saveKey, JSON.stringify({ at: Date.now(), ...info, snapshot })); return true; } catch (e) { return false; } };
  const loadSolo = () => { const s = readJson(saveKey, null); return s && s.snapshot ? s : null; };
  const clearSolo = () => { try { localStorage.removeItem(saveKey); } catch (e) { /* ignore */ } };
  const mine = () => readJson(mineKey, []);
  const remember = (g) => { const list = mine().filter((x) => x.id !== g.id); list.unshift({ ...g, at: Date.now() }); try { localStorage.setItem(mineKey, JSON.stringify(list.slice(0, 6))); } catch (e) { /* ignore */ } };
  const forget = (id) => { try { localStorage.setItem(mineKey, JSON.stringify(mine().filter((x) => x.id !== id))); } catch (e) { /* ignore */ } };
  const myName = () => localStorage.getItem(nameKey) || '';

  // ---- host bookkeeping ----
  let hosting = null; // { id, listed, timer }
  const lobbyEntry = (m, players) => ({ name: m.name, host: m.host, max: m.max, players, lock: !!m.pwh, pwh: m.pwh || null, at: Date.now() });
  async function listGame(id, m, players) { await lj('PUT', id, lobbyEntry(m, players)); if (hosting && hosting.id === id) hosting.listed = true; }
  function startBeat(id) {
    if (hosting && hosting.timer) clearInterval(hosting.timer);
    hosting = { id, listed: true, timer: setInterval(() => { if (hosting?.listed) lj('PATCH', hosting.id, { at: Date.now() }).catch(() => {}); }, 60000) };
  }
  async function endGame() { // host: take the game off the public list (the game node stays so it can still be resumed)
    if (!hosting) return; clearInterval(hosting.timer); const id = hosting.id; const was = hosting.listed; hosting = null;
    if (was) { try { await lj('DELETE', id); } catch (e) { /* offline: it ages out of the list by itself */ } }
  }

  function start() {
    return new Promise((resolve) => {
      const scr = el('<div class="screen"></div>'); document.body.appendChild(scr);
      const back = (fn) => { const b = el(`<button class="btn lb" style="position:fixed;left:10px;top:max(8px,env(safe-area-inset-top))" aria-label="Back">${icon('back')}<em>Back</em></button>`); b.onclick = fn; return b; };
      const done = (room, me, bot, extra = {}) => { clearInterval(poll); scr.remove(); resolve({ room, me, bot, ...extra }); };
      let poll = 0; const stopPoll = () => { clearInterval(poll); poll = 0; };
      const clean = () => { stopPoll(); scr.innerHTML = ''; };

      // ===== start screen =====
      async function home() {
        clean(); scr.append(back(onBack));
        scr.append(el(`<div><div class="title">${esc(title)}</div><div class="sub">${esc(tagline)}</div></div>`));
        const r = el('<div class="rules"></div>'); rules.forEach((x, i) => r.append(el(`<div class="rule">${icon(x.icon, 30)}<span>${i + 1}. ${esc(x.label)}</span></div>`))); scr.append(r);
        const col = el('<div class="lk-sec"></div>'); scr.append(col);
        const sv = loadSolo();
        if (sv) {
          const b = el(`<button class="btn primary" id="lkCont">${icon('play', 22)}<span class="lk-t">Continue<small>${esc(fmtDate(sv.at))} · Turn ${esc(sv.turn ?? '?')}</small></span></button>`);
          b.onclick = () => { unlock(); soloGo(sv); }; col.append(b);
          const nb = el(`<button class="btn" id="lkNew">${icon('plus')}New game</button>`);
          nb.onclick = () => { unlock(); confirmNew(); }; col.append(nb);
        } else { const b = el(`<button class="btn primary" id="lkSolo">${icon('user')}Play solo</button>`); b.onclick = () => { unlock(); soloGo(null); }; col.append(b); }
        const pb = el(`<button class="btn ${sv ? '' : ''}" id="lkPub">${icon('globe')}Public game</button>`); pb.onclick = () => { unlock(); publicMenu(); }; col.append(pb);
        // online games you were in: resume them
        const box = el('<div class="lk-sec" id="lkMine"></div>'); scr.append(box);
        if (note) scr.append(el(`<div class="fannote">${esc(note)}</div>`));
        for (const g of mine().slice(0, 3)) {
          try {
            const room = firebaseRoom(g.id, GAMES); const d = await room.get('');
            if (!d || !d.meta) { forget(g.id); continue; }
            if (!$('#lkMine')) return; // left this screen while loading
            let turn = '', over = '';
            try { const s = d.st?.j ? JSON.parse(d.st.j) : null; if (s) { turn = ' · Turn ' + s.turnNo; if (s.over) over = s.over.win ? ' · Escaped' : ' · Lost'; } } catch (e) { /* ignore */ }
            const b = el(`<button class="btn" data-id="${esc(g.id)}">${icon('users', 22)}<span class="lk-t">Continue: ${esc(d.meta.name || g.name)}<small>${esc(fmtDate(d.meta.at || g.at))}${esc(turn + over)}${d.meta.pwh ? ' · Password' : ''}</small></span></button>`);
            b.onclick = () => { unlock(); resumeOnline(g, d); }; box.append(b);
          } catch (e) { /* offline: skip */ }
        }
      }
      function confirmNew() {
        clean(); scr.append(back(home));
        scr.append(el(`<div class="lk-h">${icon('alert', 26)}Start a new game?</div>`));
        scr.append(el('<div class="sub">This replaces your saved solo game.</div>'));
        const row = el(`<div class="row"><button class="btn" id="lkNo">${icon('back')}Keep my save</button><button class="btn primary" id="lkYes">${icon('check')}New game</button></div>`); scr.append(row);
        $('#lkNo', row).onclick = home; $('#lkYes', row).onclick = () => { clearSolo(); soloGo(null); };
      }
      async function soloGo(sv) {
        const room = localRoom();
        await room.put('', { meta: { mode: gameKey, v: 1, g: 1, at: Date.now() }, seat: { p1: pid, p2: 'solo' } });
        done(room, 'p1', true, { resume: sv ? sv.snapshot : null, name: 'Solo', isHost: true });
      }

      // ===== public game menu =====
      function publicMenu() {
        clean(); scr.append(back(home));
        scr.append(el(`<div class="lk-h">${icon('globe', 28)}Public game</div>`));
        const col = el(`<div class="lk-sec"><button class="btn primary" id="lkHost">${icon('plus')}Host a game</button><button class="btn" id="lkOpen">${icon('join')}Open games</button></div>`); scr.append(col);
        $('#lkHost', col).onclick = hostForm; $('#lkOpen', col).onclick = openGames;
      }

      // ===== host =====
      function hostForm() {
        clean(); scr.append(back(publicMenu));
        scr.append(el(`<div class="lk-h">${icon('plus', 26)}Host a game</div>`));
        const f = el(`<div class="lk-sec">
          <div class="lk-f"><label for="lkMy">Your name</label><input class="lk-in" id="lkMy" maxlength="16" autocomplete="off" placeholder="Explorer"></div>
          <div class="lk-f"><label for="lkNm">Game name</label><input class="lk-in" id="lkNm" maxlength="24" autocomplete="off"></div>
          <div class="lk-f"><label for="lkPw">Password (optional)</label><input class="lk-in" id="lkPw" type="password" maxlength="24" autocomplete="new-password" placeholder="No password"></div>
          <div class="lk-f"><label>Players</label>${minPlayers === maxPlayers ? `<div class="lk-step"><b>${maxPlayers}</b><span class="sub">This game is for ${maxPlayers} players.</span></div>` : `<div class="lk-step"><button class="btn" id="lkM" aria-label="Fewer players">${icon('zoomout', 20)}<em>Fewer</em></button><b id="lkN">${maxPlayers}</b><button class="btn" id="lkP" aria-label="More players">${icon('plus', 20)}<em>More</em></button></div>`}</div>
          <div class="lk-err" id="lkEr"></div>
          <button class="btn primary" id="lkGo">${icon('check')}Start hosting</button></div>`);
        scr.append(f);
        const my = $('#lkMy', f), nm = $('#lkNm', f); let nameTouched = false, n = maxPlayers;
        my.value = myName(); const defName = () => (my.value.trim() ? my.value.trim() + "'s game" : 'My game'); nm.value = defName();
        my.oninput = () => { if (!nameTouched) nm.value = defName(); }; nm.oninput = () => { nameTouched = true; };
        if (minPlayers !== maxPlayers) { $('#lkM', f).onclick = () => { n = Math.max(minPlayers, n - 1); $('#lkN', f).textContent = n; }; $('#lkP', f).onclick = () => { n = Math.min(maxPlayers, n + 1); $('#lkN', f).textContent = n; }; }
        $('#lkGo', f).onclick = async () => {
          const host = my.value.trim() || 'Explorer'; const name = nm.value.trim() || defName(); const pw = $('#lkPw', f).value;
          try { localStorage.setItem(nameKey, host); } catch (e) { /* ignore */ }
          clean(); scr.append(el('<div class="dots"><span></span><span></span><span></span></div>'));
          try {
            const id = newGameId(); const room = firebaseRoom(id, GAMES);
            const meta = { mode: gameKey, v: 1, g: 1, at: Date.now(), name, host, max: n, hostPid: pid, pwh: pw ? await sha256Hex(id + ':' + pw) : null };
            await room.put('', { meta, seat: { p1: pid } });
            remember({ id, name, role: 'p1' }); await listGame(id, meta, 1); startBeat(id);
            waiting(room, meta);
          } catch (e) { toast('No connection. Try again.'); hostForm(); }
        };
      }
      function waiting(room, meta) {
        clean(); scr.append(back(home));
        scr.append(el(`<div class="lk-h">${icon('users', 28)}${esc(meta.name)}</div>`));
        scr.append(el(`<div class="sub" id="lkWho">Waiting for players · 1/${meta.max}${meta.pwh ? ' · ' + lock() : ''}</div>`));
        scr.append(el('<div class="dots"><span></span><span></span><span></span></div>'));
        scr.append(el('<div class="lk-note">Your game is on the Open games list. You can leave and come back with Continue.</div>'));
        const stop = room.listen((m) => {
          const seats = m && m.seat ? Object.keys(m.seat).length : 0; const w = $('#lkWho'); if (w) w.innerHTML = `Waiting for players · ${seats}/${meta.max}${meta.pwh ? ' · ' + lock() : ''}`;
          if (seats >= meta.max) { stop(); audio?.chime?.(); lj('DELETE', room.code).catch(() => {}); if (hosting) hosting.listed = false; done(room, 'p1', false, { name: meta.name, isHost: true, id: room.code }); }
        });
        const bb = $('.btn.lb', scr); bb.onclick = () => { stop(); home(); };
      }

      // ===== open games =====
      async function fetchList() {
        const all = (await lj('GET', '')) || {}; const now = Date.now(); const out = [];
        for (const [id, g] of Object.entries(all)) {
          if (!g || typeof g.name !== 'string') continue;
          if (now - (g.at || 0) > staleHours * 36e5) { lj('DELETE', id).catch(() => {}); continue; } // tidy old listings under the new lobby path only
          if (now - (g.at || 0) > listHours * 36e5) continue;
          if ((g.players || 1) >= (g.max || maxPlayers)) continue;
          out.push({ id, ...g });
        }
        return out.sort((a, b) => (b.at || 0) - (a.at || 0));
      }
      function openGames() {
        clean(); scr.append(back(publicMenu));
        scr.append(el(`<div class="lk-h">${icon('join', 26)}Open games</div>`));
        const list = el('<div class="lk-list"><div class="lk-empty">Looking for games…</div></div>'); scr.append(list);
        const rb = el(`<button class="btn" id="lkRef">${icon('repeat', 20)}Refresh</button>`); scr.append(rb);
        const paint = async () => {
          let games; try { games = await fetchList(); } catch (e) { list.innerHTML = '<div class="lk-empty">No connection. Tap Refresh.</div>'; return; }
          if (!$('.lk-list')) return;
          list.innerHTML = '';
          if (!games.length) { list.append(el('<div class="lk-empty">No open games right now. Host one and others can join.</div>')); return; }
          for (const g of games) {
            const row = el(`<div class="lk-g"><div class="lk-gi"><b>${esc(g.name)}</b><span>Host: ${esc(g.host || '?')} <span>Players ${esc(g.players || 1)}/${esc(g.max || maxPlayers)}</span>${g.lock ? lock() : ''}</span></div><button class="btn primary">${icon('join', 20)}Join</button></div>`);
            $('.btn', row).onclick = () => { unlock(); tryJoin(g); }; list.append(row);
          }
        };
        rb.onclick = paint; paint(); poll = setInterval(paint, 5000);
      }
      function passwordPrompt(g) {
        clean(); scr.append(back(openGames));
        scr.append(el(`<div class="lk-h">${icon('lock', 28)}${esc(g.name)}</div>`));
        const f = el(`<div class="lk-sec"><div class="lk-f"><label for="lkJp">Password</label><input class="lk-in" id="lkJp" type="password" autocomplete="off" maxlength="24"></div><div class="lk-err" id="lkEr"></div>
          <button class="btn primary" id="lkOk">${icon('join')}Join</button></div>`); scr.append(f);
        const inp = $('#lkJp', f), er = $('#lkEr', f);
        const go = async () => {
          const h = await sha256Hex(g.id + ':' + inp.value);
          if (h !== g.pwh) { er.textContent = 'Wrong password'; er.classList.remove('shake'); void er.offsetWidth; er.classList.add('shake'); inp.select(); return; }
          claim(g);
        };
        $('#lkOk', f).onclick = go; inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }); setTimeout(() => inp.focus(), 60);
      }
      async function tryJoin(g) {
        // already one of the players? then it is a resume, no password needed
        try { const room = firebaseRoom(g.id, GAMES); const seat = await room.get('seat'); if (seat && Object.values(seat).includes(pid)) return resumeOnline({ id: g.id, name: g.name, role: Object.keys(seat).find((k) => seat[k] === pid) }, null, room); } catch (e) { toast('No connection. Try again.'); return; }
        if (g.lock) passwordPrompt(g); else claim(g);
      }
      async function claim(g) {
        const room = firebaseRoom(g.id, GAMES); let data;
        try { data = await room.get(''); } catch (e) { toast('No connection. Try again.'); return openGames(); }
        if (!data || !data.meta) { toast('That game is gone.'); return openGames(); }
        const seat = data.seat || {}; const max = data.meta.max || maxPlayers;
        if (Object.values(seat).includes(pid)) return resumeOnline({ id: g.id, name: g.name, role: Object.keys(seat).find((k) => seat[k] === pid) }, data, room);
        const free = Array.from({ length: max }, (_, i) => 'p' + (i + 1)).find((k) => !seat[k]);
        if (!free) { toast('That game is full.'); return openGames(); }
        try {
          await room.patch('seat', { [free]: pid });
          const after = await room.get('seat'); // two people grabbing the same seat: the later write wins, so check we really hold it
          if (!after || after[free] !== pid) { toast('That seat was just taken.'); return openGames(); }
          lj('GET', g.id).then((e) => { if (!e) return; if (Object.keys(after).length >= max) lj('DELETE', g.id); else lj('PATCH', g.id, { players: Object.keys(after).length, at: Date.now() }); }).catch(() => {}); // a full game comes off the list
        } catch (e) { toast('No connection. Try again.'); return openGames(); }
        remember({ id: g.id, name: data.meta.name, role: free }); audio?.chime?.();
        done(room, free, false, { name: data.meta.name, isHost: false, id: g.id });
      }
      async function resumeOnline(g, data, room0) {
        const room = room0 || firebaseRoom(g.id, GAMES);
        try { data = data || await room.get(''); } catch (e) { toast('No connection. Try again.'); return; }
        if (!data || !data.meta) { forget(g.id); toast('That game is gone.'); return home(); }
        const seat = data.seat || {}; const role = Object.keys(seat).find((k) => seat[k] === pid) || g.role;
        if (!seat[role] || seat[role] !== pid) { toast('You are not in that game.'); forget(g.id); return home(); }
        const isHost = data.meta.hostPid === pid; const seats = Object.keys(seat).length; const max = data.meta.max || maxPlayers;
        remember({ id: g.id, name: data.meta.name, role });
        if (isHost && seats < max) { // host came back before the game filled: show it on the list again and wait
          try { await listGame(g.id, data.meta, seats); startBeat(g.id); } catch (e) { /* ignore */ }
          return waiting(room, { ...data.meta });
        }
        if (isHost && !data.st && seats >= max) { /* full but not started yet: just go in, the game sets itself up */ }
        done(room, role, false, { name: data.meta.name, isHost, id: g.id, resumed: true });
      }

      home();
    });
  }

  // called by the game: touch the pointer so Continue shows the right time, and keep the host listing fresh
  const touch = (id, name, role) => { remember({ id, name, role }); if (hosting?.listed) lj('PATCH', hosting.id, { at: Date.now() }).catch(() => {}); };
  return { start, saveSolo, loadSolo, clearSolo, endGame, touch, sha256Hex, fmtDate };
}
