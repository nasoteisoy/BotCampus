// Spectre Spire: Haunt Haulers. Boot, menus, online rooms, the game loop and juice.
import * as THREE from 'three';
import { HUNTERS, T, TOWER_SIZES, GHOSTS } from './config.js?v=11';
import { Sim, GHOST_KINDS, LOOT_KINDS, HI, aimVector } from './sim.js?v=11';
import { buildFloor, flowField, flowDir, openFront } from './tower.js?v=11';
import { View } from './world3d.js?v=11';
import { createInput } from './input.js?v=11';
import { createParticles, createPopups, createShake } from './fx.js?v=11';
import { initAudio, sfx, setHum, setSound, startAmbience, stopAmbience, setDanger, setGhostNear } from './audio.js?v=11';
import { LocalPlayer } from './player.js?v=11';
import * as net from './net.js?v=11';
import { $, show, current, hydrateIcons, toast, initTips, renderHunters, renderShop, helpHTML, settingsFieldsHTML } from './ui.js?v=11';
import { startGuide, stopGuide } from './guide.js?v=11';
import { resetHud, updateTopBar, updateAim, aimText, updateLabels, esc, drawMap } from './hud.js?v=11';

const QA = new URLSearchParams(location.search).has('qa');
const r2 = (v) => Math.round(v * 100) / 100;
const r3 = (v) => Math.round(v * 1000) / 1000;

// ---------- settings (saved on this device)
const SKEY = 'spectreSpire:settings';
const settings = { sens: 1, sensMouse: 1, sensTouch: 1, fov: 75, invertY: false, shake: true, bob: true, sound: true, joyRun: true, name: '', hunter: 0, tower: 4, bots: 3 };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SKEY) || '{}')); } catch (e) { /* fresh settings */ }
if (!TOWER_SIZES.includes(settings.tower)) settings.tower = TOWER_SIZES[0];
const clamp = (v, lo, hi, fallback) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback; };

// slider is a 16:9-equivalent vertical FOV (75° default matches today's desktop).
// on tall/narrow screens we add vertical FOV so the horizontal view doesn't shrink to a tunnel.
function verticalFov(slider, aspect) {
  const s = Math.max(60, Math.min(110, slider));
  if (!(aspect > 0) || aspect >= 1) return s;
  const t = Math.min(1, (1 - aspect) / (1 - 9 / 16));
  return Math.min(120, s + t * 20);
}
function viewFov() {
  const aspect = (view.w || window.innerWidth) / Math.max(1, view.h || window.innerHeight);
  return verticalFov(settings.fov, aspect);
}
function syncStaminaUI() {
  const v = Math.max(0, Math.min(1, S && S.stamina != null ? S.stamina : 1));
  const stickBar = document.getElementById('stamStick');
  if (stickBar) {
    const i = stickBar.querySelector('i');
    if (i) i.style.transform = `scaleX(${v})`;
    stickBar.classList.toggle('low', v < 0.35 && v > 0.02);
    stickBar.classList.toggle('empty', v <= 0.12);
  }
  const deskBar = document.getElementById('stamBar');
  if (deskBar) {
    const i = deskBar.querySelector('i');
    if (i) i.style.transform = `scaleX(${v})`;
    const show = document.body.classList.contains('desk') && S && (S.sprintOn || v < 0.999);
    deskBar.hidden = !show;
    deskBar.classList.toggle('low', v < 0.35);
    deskBar.classList.toggle('empty', v <= 0.12);
  }
}
function cueGhosts(snap, dt) {
  if (!snap || snap.ph !== 'play') { setGhostNear(0); return; }
  let nearest = 99, nearCol = 0xb8ffe8;
  for (const g of snap.g) {
    const dist = Math.hypot(g[2] - player.x, g[4] - player.z);
    if (dist < nearest) {
      nearest = dist;
      const def = GHOSTS[GHOST_KINDS[g[1]]];
      if (def) nearCol = def.color;
    }
    if (dist < 9 && Math.random() < dt * 2.4) {
      const def = GHOSTS[GHOST_KINDS[g[1]]];
      particles.spawn(g[2] + (Math.random() - 0.5) * 0.5, g[3] + 0.35 + Math.random() * 0.4, g[4] + (Math.random() - 0.5) * 0.5, 0, 0.25 + Math.random() * 0.2, 0, def ? def.color : 0xb8ffe8, 0.07, 0.45, 0);
    }
  }
  setGhostNear(nearest < 10 ? 1 - nearest / 10 : 0);
}

if (settings.sensMouse == null) settings.sensMouse = settings.sens ?? 1;
if (settings.sensTouch == null) settings.sensTouch = settings.sens ?? 1;
if (settings.joyRun == null) settings.joyRun = true;
settings.sensMouse = clamp(settings.sensMouse, 0.2, 2.5, 1);
settings.sensTouch = clamp(settings.sensTouch, 0.2, 4, 1);
settings.fov = clamp(settings.fov, 60, 110, 75);
const saveSettings = () => { try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch (e) { /* private mode */ } };
saveSettings();

// ---------- boot
hydrateIcons();
initTips();
const view = new View($('#view'));
const particles = createParticles(view.scene);
const popups = createPopups($('#pops'), view.camera);
const shake = createShake();
const player = new LocalPlayer();
const input = createInput({
  canvas: $('#view'), stickZone: $('#stickZone'), lookZone: $('#lookZone'), stickEl: $('#stick'), knobEl: $('#knob'),
  buttons: { suck: $('#bSuck'), grab: $('#bMap'), skill: $('#bSkill'), jump: $('#bJump'), guide: $('#guideBtn'), use: $('#useBtn') },
  onPause: () => openPause(), settings,
});
const fine = matchMedia('(pointer: fine)').matches && !('ontouchstart' in window);
document.body.classList.toggle('desk', fine);
window.addEventListener('touchstart', () => document.body.classList.remove('desk'), { once: true, passive: true });
window.addEventListener('resize', () => { view.resize(); particles.setScale(view.h); });
particles.setScale(view.h);
setSound(settings.sound);
document.addEventListener('pointerdown', () => initAudio(), { capture: true });
$('#helpBody').innerHTML = helpHTML();
$('#nameIn').value = settings.name;
$('#nameIn').addEventListener('input', () => { settings.name = $('#nameIn').value.trim().slice(0, 14); saveSettings(); });
const myName = () => settings.name || 'Hunter';
const MY_ID = net.makeId();

// title screen backdrop: a slowly turning floor
let backdrop = buildFloor({ runSeed: 777, n: 4, type: 'hunt' });
view.buildFloor(backdrop);
view.setGun(HUNTERS[settings.hunter].color);
view.gun.visible = false;

// ---------- menus
let setupMode = 'solo';
document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => { sfx.click(); show('sMenu'); }));
$('#mSolo').onclick = () => openSetup('solo');
$('#mHost').onclick = () => openSetup('host');
$('#mJoin').onclick = () => { sfx.click(); $('#joinErr').textContent = ''; show('sJoin'); $('#codeIn').focus(); };
let helpBack = 'sMenu';
const openHelp = () => { helpBack = current() || null; show('sHelp'); };
$('#mHelp').onclick = openHelp;
$('#helpClose').onclick = () => { if (helpBack && helpBack !== 'sHelp') show(helpBack); else { show(null); resumeInput(); } };

let guideBack = 'sMenu';
function openGuide() {
  sfx.click();
  guideBack = current() || 'sMenu';
  if (S) { input.state.enabled = false; input.unlock(); if (S.role === 'solo') S.paused = true; }
  show('sGuide');
  startGuide($('#guideList'));
}
function closeGuide() {
  stopGuide();
  if (guideBack && guideBack !== 'sGuide' && guideBack !== 'sHelp') show(guideBack);
  else if (S) { show(null); resumeInput(); }
  else show('sMenu');
}
$('#mGuide').onclick = openGuide;
$('#pauseGuide').onclick = openGuide;
$('#guideClose').onclick = () => { sfx.click(); closeGuide(); };
$('#guideDone').onclick = () => { sfx.click(); closeGuide(); };

function openSetup(mode) {
  sfx.click();
  setupMode = mode;
  $('#setupCrumb').textContent = mode === 'solo' ? 'Spectre Spire › Solo › Set up' : 'Spectre Spire › Create a room › Set up';
  $('#setupGoText').textContent = mode === 'solo' ? 'Start' : 'Open room';
  $('#botsBox').hidden = mode !== 'solo';
  const pick = () => renderHunters($('#hunterGrid'), { selected: settings.hunter, onPick: (i) => { settings.hunter = i; saveSettings(); sfx.click(); pick(); } });
  pick();
  $('#towerSeg').innerHTML = TOWER_SIZES.map((n) => `<button data-n="${n}" class="${n === settings.tower ? 'sel' : ''}">${n}<small>levels</small></button>`).join('');
  $('#towerSeg').onclick = (e) => { const b = e.target.closest('[data-n]'); if (!b) return; settings.tower = +b.dataset.n; saveSettings(); sfx.click(); openSetup(setupMode); };
  $('#botCount').textContent = settings.bots;
  show('sSetup');
}
$('#botMinus').onclick = () => { settings.bots = Math.max(0, settings.bots - 1); $('#botCount').textContent = settings.bots; saveSettings(); sfx.click(); };
$('#botPlus').onclick = () => { settings.bots = Math.min(5, settings.bots + 1); $('#botCount').textContent = settings.bots; saveSettings(); sfx.click(); };
$('#setupGo').onclick = () => { sfx.click(); if (setupMode === 'solo') startSolo(); else createRoom(); };
$('#codeIn').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
$('#codeIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinRoom(); });
$('#joinGo').onclick = () => joinRoom();

// ---------- pause and settings
const SET_NUM = new Set(['sensMouse', 'sensTouch', 'fov']);
const setLabel = (key, v) => key === 'fov' ? Math.round(v) + '°' : Math.round(v * 100) + '%';
function syncSettingsUI() {
  for (const el of document.querySelectorAll('[data-set]')) {
    const key = el.dataset.set;
    if (el.type === 'checkbox') el.checked = !!settings[key];
    else el.value = settings[key];
  }
  for (const el of document.querySelectorAll('[data-sv]')) el.textContent = setLabel(el.dataset.sv, settings[el.dataset.sv]);
}
function bindSettings() {
  for (const box of document.querySelectorAll('[data-settings]')) box.innerHTML = settingsFieldsHTML();
  document.querySelectorAll('[data-set]').forEach((el) => {
    el.addEventListener('input', () => {
      const key = el.dataset.set;
      settings[key] = SET_NUM.has(key) ? +el.value : el.checked;
      if (key === 'sensMouse') settings.sensMouse = settings.sens = clamp(settings.sensMouse, 0.2, 2.5, 1);
      if (key === 'sensTouch') settings.sensTouch = settings.sens = clamp(settings.sensTouch, 0.2, 4, 1);
      if (key === 'fov') settings.fov = clamp(settings.fov, 60, 110, 75);
      saveSettings(); setSound(settings.sound); syncSettingsUI();
    });
  });
  syncSettingsUI();
}
bindSettings();
let settingsBack = 'sMenu';
function openSettings(back) {
  settingsBack = back || (S ? 'sPause' : 'sMenu');
  syncSettingsUI();
  show('sSettings');
}
function closeSettings() { sfx.click(); if (settingsBack === 'sPause' && S) { syncSettingsUI(); show('sPause'); } else show('sMenu'); }
function openPause() {
  if (!S || S.phase === 'win' || S.phase === 'lose' || S.phase === 'shop' || S.phase === 'lift' || current()) return;
  input.state.enabled = false; input.unlock(); input.reset();
  syncSettingsUI();
  $('#pauseNote').textContent = S.role === 'solo' ? 'The game is paused.' : 'Online games keep going while this menu is open.';
  S.paused = S.role === 'solo';
  show('sPause');
}
function resumeInput() { if (S) { S.paused = false; input.state.enabled = true; } }
$('#pauseBtn').addEventListener('click', openPause);
$('#helpBtn').addEventListener('click', () => { if (S) { input.state.enabled = false; input.unlock(); S.paused = S.role === 'solo'; } openHelp(); });
$('#resumeBtn').onclick = () => { sfx.click(); show(null); resumeInput(); };
$('#pauseHelp').onclick = openHelp;
$('#quitBtn').onclick = () => leaveGame('You left the game.');
$('#mSettings').onclick = () => { sfx.click(); openSettings('sMenu'); };
$('#setBack').onclick = closeSettings;
$('#setDone').onclick = closeSettings;

// =====================================================================
// Game session
// =====================================================================
let S = null;

function newSession(role, extra) {
  return { role, me: MY_ID, phase: 'play', paused: false, snap: null, buf: [], floorKey: '', floor: null, lastEid: -1, eidPrimed: false,
    want: -1, wantT: 0, abSeq: 0, buySeq: 0, buyItem: null, useSeq: 0, useId: -1, readyFor: 0, sendT: 0, lastSnapAt: performance.now(), stopFns: [],     revealShown: false, hint: null, hintT: 0, startedAt: performance.now(), ...extra };
}

function startSolo() {
  const roster = [{ pid: MY_ID, name: myName(), h: settings.hunter, ctrl: 'local' }];
  const free = HUNTERS.map((_, i) => i).filter((i) => i !== settings.hunter);
  for (let i = 0; i < settings.bots; i++) roster.push({ pid: 'bot' + i, name: HUNTERS[free[i]].name, h: free[i], ctrl: 'bot' });
  const sim = new Sim({ runSeed: (Math.random() * 1e9) | 0, tower: settings.tower, roster });
  beginGame(newSession('solo', { sim }));
}

function beginGame(sess) {
  S = sess;
  show(null);
  $('#hud').hidden = false;
  resetHud();
  input.reset(); input.state.enabled = true;
  if (fine && !input.state.touch) toast('Click the game to look around with the mouse.', 3500);
}

function leaveGame(msg) {
  if (!S) return;
  const s = S; S = null;
  s.quit = true;
  stopAwayBeat(); stopAmbience();
  showAway(false);
  s.stopFns.forEach((f) => f());
  if (s.role === 'host') { net.netPatch(s.code, 'meta', { phase: 'closed' }).catch(() => {}); setTimeout(() => net.netDelete(s.code).catch(() => {}), 4000); }
  if (s.role === 'guest') { net.netDelete(s.code, 'p/' + MY_ID).catch(() => {}); net.netDelete(s.code, 'lobby/' + MY_ID).catch(() => {}); }
  setHum(false); setGhostNear(0); input.unlock(); input.reset(); input.state.enabled = false;
  $('#hud').hidden = true;
  popups.clear(); particles.clear(); resetHud();
  view.clearFloor(); for (const o of view.hunters.values()) view.scene.remove(o.mesh); view.hunters.clear();
  view.mateLights.forEach((l) => { l.visible = false; });
  view.buildFloor(backdrop); view.gun.visible = false;
  show('sMenu');
  if (msg) toast(msg);
}

// ---------- online: host
async function createRoom() {
  const btn = $('#setupGo'); btn.disabled = true;
  try {
    let code = net.makeCode();
    for (let i = 0; i < 4 && (await net.netGet(code, 'meta')); i++) code = net.makeCode();
    await net.netPut(code, 'meta', { host: MY_ID, v: net.PROTOCOL, tower: settings.tower, phase: 'lobby', at: Date.now() });
    await net.netPut(code, 'lobby/' + MY_ID, { n: myName(), h: settings.hunter, rd: 1, t: Date.now() });
    openLobby({ code, host: true });
  } catch (e) { toast('Could not open a room: ' + e.message); }
  btn.disabled = false;
}

// ---------- online: guest
async function joinRoom() {
  const code = $('#codeIn').value.trim().toUpperCase();
  if (code.length !== 4) { $('#joinErr').textContent = 'Type the 4-letter code.'; return; }
  $('#joinGo').disabled = true; $('#joinErr').textContent = 'Joining…';
  try {
    const meta = await net.netGet(code, 'meta');
    if (!meta || meta.phase === 'closed') throw new Error('No open room with the code ' + code + '.');
    if (meta.v !== net.PROTOCOL) throw new Error('That room runs a different version. Reload the page.');
    const lobby = (await net.netGet(code, 'lobby')) || {};
    const taken = new Set(Object.values(lobby).map((p) => p.h));
    let h = settings.hunter; if (taken.has(h)) h = HUNTERS.findIndex((_, i) => !taken.has(i));
    if (h < 0) throw new Error('The room is full (6 hunters).');
    await net.netPut(code, 'lobby/' + MY_ID, { n: myName(), h, rd: 0, t: Date.now() });
    $('#joinErr').textContent = '';
    openLobby({ code, host: false, meta });
  } catch (e) { $('#joinErr').textContent = e.message; }
  $('#joinGo').disabled = false;
}

// ---------- lobby (both)
let L = null;
function openLobby({ code, host, meta }) {
  L = { code, host, lobby: {}, friends: [], ready: host, myH: settings.hunter, tower: meta ? meta.tower : settings.tower, stop: [], beat: 0 };
  $('#lobbyCode').textContent = code; $('#lobbyCode2').textContent = code;
  $('#startBtn').hidden = !host; $('#readyBtn').hidden = host;
  $('#addFriend').hidden = !(host && myName() === 'chumiboy');
  $('#lobbyNote').textContent = host ? 'Friends open this game, tap Join a room and type the code.' : 'Waiting for the host to start. Tap Ready when you are set.';
  $('#lobbyTower').textContent = `Run: ${L.tower} levels.`;
  show('sLobby');
  L.stop.push(net.listen(code, 'lobby', (m) => { if (!L) return; L.lobby = m || {}; if (L.lobby[MY_ID]) L.myH = L.lobby[MY_ID].h; renderLobby(); }));
  if (!host) L.stop.push(net.listen(code, 'meta', (m) => {
    if (!L) return;
    if (!m || m.phase === 'closed') { closeLobby(); show('sMenu'); toast('The host closed the room.'); return; }
    if (m.phase === 'play' && m.seed) { const c = L.code; closeLobby(true); startGuest(c); }
  }));
  L.beat = setInterval(() => { if (L) net.netPatch(code, 'lobby/' + MY_ID, { t: Date.now() }).catch(() => {}); }, 4000);
  renderLobby();
}
function closeLobby(keep) {
  if (!L) return;
  L.stop.forEach((f) => f()); clearInterval(L.beat);
  if (!keep) { if (L.host) { net.netPatch(L.code, 'meta', { phase: 'closed' }).catch(() => {}); setTimeout(() => net.netDelete(L.code).catch(() => {}), 3000); } else net.netDelete(L.code, 'lobby/' + MY_ID).catch(() => {}); }
  L = null;
}
const freshLobby = () => Object.entries(L.lobby).filter(([, p]) => p && Date.now() - (p.t || 0) < 20000);
function renderLobby() {
  if (!L) return;
  const rows = freshLobby().map(([pid, p]) => ({ pid, name: p.n, h: p.h, rd: p.rd, me: pid === MY_ID, host: pid === (L.host ? MY_ID : null) }));
  for (const f of L.friends) rows.push({ pid: f.pid, name: f.name, h: f.h, rd: 1, friend: true });
  $('#lobbyCount').textContent = `(${rows.length}/6)`;
  $('#lobbyList').innerHTML = rows.map((r) => `<div class="lrow" style="--c:${HUNTERS[r.h]?.css || '#888'}"><span class="dot"></span><span class="nm">${esc(r.name)}${r.me ? ' (you)' : ''}<br><span class="tag">${HUNTERS[r.h]?.name || ''} · ${HUNTERS[r.h]?.abilityName || ''}${r.friend ? ' · computer friend' : ''}</span></span><span class="rd ${r.rd ? 'on' : ''}">${r.rd ? 'Ready' : 'Not ready'}</span></div>`).join('');
  const taken = new Set(rows.filter((r) => !r.me).map((r) => r.h));
  renderHunters($('#lobbyHunters'), { selected: L.myH, taken, compact: true, onPick: (i) => {
    L.myH = i; settings.hunter = i; saveSettings(); sfx.click();
    net.netPatch(L.code, 'lobby/' + MY_ID, { h: i }).catch(() => {});
    renderLobby();
  } });
  $('#readyBtn').classList.toggle('on', !!L.ready);
  $('#readyBtn').querySelector('span').textContent = L.ready ? 'Ready!' : 'Ready';
  const guests = rows.filter((r) => !r.me && !r.friend);
  $('#startBtn').disabled = !(guests.every((r) => r.rd));
  $('#addFriend').disabled = rows.length >= 6;
}
$('#readyBtn').onclick = () => { if (!L) return; L.ready = !L.ready; sfx.click(); net.netPatch(L.code, 'lobby/' + MY_ID, { rd: L.ready ? 1 : 0 }).catch(() => {}); renderLobby(); };
$('#lobbyLeave').onclick = () => { closeLobby(); show('sMenu'); };
$('#copyCode').onclick = () => { try { navigator.clipboard.writeText(L.code); toast('Code copied'); } catch (e) { toast('Code: ' + L.code); } };
$('#addFriend').onclick = () => {
  if (!L || myName() !== 'chumiboy') return;
  const used = new Set([...freshLobby().map(([, p]) => p.h), ...L.friends.map((f) => f.h)]);
  const h = HUNTERS.findIndex((_, i) => !used.has(i)); if (h < 0) return;
  L.friends.push({ pid: 'friend' + (L.friends.length + 1), name: 'Friend ' + (L.friends.length + 1), h });
  sfx.click(); renderLobby();
};
$('#startBtn').onclick = async () => {
  if (!L || !L.host) return;
  sfx.click();
  const used = new Set();
  const roster = [];
  const entries = freshLobby().sort(([a], [b]) => (a === MY_ID ? -1 : b === MY_ID ? 1 : 0));
  for (const [pid, p] of entries) {
    let h = p.h; if (used.has(h)) h = HUNTERS.findIndex((_, i) => !used.has(i));
    used.add(h); roster.push({ pid, name: p.n || 'Hunter', h, ctrl: pid === MY_ID ? 'local' : 'remote' });
  }
  for (const f of L.friends) { let h = f.h; if (used.has(h)) h = HUNTERS.findIndex((_, i) => !used.has(i)); used.add(h); roster.push({ pid: f.pid, name: f.name, h, ctrl: 'bot' }); }
  const seed = (Math.random() * 1e9) | 0, code = L.code, tower = L.tower;
  closeLobby(true);
  const sim = new Sim({ runSeed: seed, tower, roster });
  const sess = newSession('host', { sim, code, sender: net.makeSender(code, 's'), lastSeen: new Map() });
  sess.sender.send(sim.snapshot());
  await net.netPatch(code, 'meta', { phase: 'play', seed, host: MY_ID, away: 0, drop: 0, hb: Date.now() }).catch(() => {});
  attachHostNet(sess, code);
  beginGame(sess);
};

function startGuest(code) {
  const sess = newSession('guest', { code, sender: net.makeSender(code, 'p/' + MY_ID) });
  attachGuestNet(sess, code);
  beginGame(sess);
}

function attachHostNet(sess, code) {
  sess.sender = sess.sender || net.makeSender(code, 's');
  sess.lastSeen = sess.lastSeen || new Map();
  sess.stopFns.push(net.listen(code, 'p', (m) => {
    if (!S || S !== sess || !m || !sess.sim) return;
    for (const [pid, inp] of Object.entries(m)) {
      if (pid === MY_ID || !inp) continue;
      if (!sess.sim.hunters.has(pid)) continue;
      if (inp._seen !== inp.t) { inp._seen = inp.t; sess.lastSeen.set(pid, performance.now()); }
      sess.sim.setInput(pid, inp);
    }
  }));
  sess.stopFns.push(net.listen(code, 'lobby', (m) => { // late joiners and leavers
    if (!S || S !== sess || !sess.sim) return;
    const lob = m || {};
    for (const [pid, p] of Object.entries(lob)) {
      if (pid === MY_ID || !p || sess.sim.hunters.has(pid) || Date.now() - (p.t || 0) > 20000) continue;
      const usedH = new Set([...sess.sim.hunters.values()].map((h) => h.h));
      if (usedH.size >= 6) continue;
      let h = p.h; if (usedH.has(h)) h = HUNTERS.findIndex((_, i) => !usedH.has(i));
      sess.sim.addHunter({ pid, name: p.n || 'Hunter', h, ctrl: 'remote' });
      sess.lastSeen.set(pid, performance.now());
      toast(`${p.n || 'A hunter'} joined!`);
    }
    for (const h of [...sess.sim.hunters.values()]) if (h.ctrl === 'remote' && !lob[h.pid]) sess.sim.removeHunter(h.pid);
  }));
  const beat = setInterval(() => {
    if (!S || S !== sess) return;
    net.netPatch(code, 'lobby/' + MY_ID, { t: Date.now() }).catch(() => {});
    if (!document.hidden) net.netPatch(code, 'meta', { hb: Date.now(), away: 0, drop: 0 }).catch(() => {});
  }, 4000);
  sess.stopFns.push(() => clearInterval(beat));
  sess.stopFns.push(net.listen(code, 'meta', (m) => {
    if (!S || S !== sess) return;
    sess.meta = m;
    if (!m || m.phase === 'closed') { leaveGame('The game ended.'); return; }
    if (m.host && m.host !== MY_ID) demoteToGuest();
  }));
}

function attachGuestNet(sess, code) {
  sess.stopFns.push(net.listen(code, 's', (s) => {
    if (!S || S !== sess || !s || !s.h) return;
    for (const k of ['g', 'l', 'c', 'w', 'e', 'op']) if (!Array.isArray(s[k])) s[k] = s[k] ? Object.values(s[k]) : []; // the database drops empty lists
    sess.buf.push({ at: performance.now(), s }); if (sess.buf.length > 12) sess.buf.shift();
    sess.lastSnapAt = performance.now();
  }));
  sess.stopFns.push(net.listen(code, 'meta', (m) => {
    if (S !== sess) return;
    sess.meta = m;
    if (!m || m.phase === 'closed') { leaveGame('The host ended the game.'); return; }
    if (m.drop && m.host !== MY_ID) tryBecomeHost('drop');
  }));
  const beat = setInterval(() => net.netPatch(code, 'lobby/' + MY_ID, { t: Date.now() }).catch(() => {}), 4000);
  sess.stopFns.push(() => clearInterval(beat));
}

function showAway(on, title, text) {
  const el = $('#away');
  if (!on) { el.hidden = true; return; }
  if (title) $('#awayTitle').textContent = title;
  if (text) $('#awayText').textContent = text;
  el.hidden = false;
}

let awayWorker = null;
function stopAwayBeat() {
  if (!awayWorker) return;
  try { awayWorker.postMessage({ stop: 1 }); awayWorker.terminate(); } catch (e) { /* already dead */ }
  awayWorker = null;
}
function startAwayBeat(code) {
  stopAwayBeat();
  try {
    awayWorker = new Worker(new URL('./away-beat.js', import.meta.url));
    awayWorker.postMessage({ url: net.roomUrl(code, 'meta') });
  } catch (e) { /* workers unavailable */ }
}

function setHostAway(hidden) {
  if (!S || S.role !== 'host' || !S.sim || !S.sender) return;
  S.hostAway = !!hidden;
  if (hidden) {
    const snap = S.sim.snapshot(); snap.away = 1;
    S.sender.send(snap);
    net.netPatch(S.code, 'meta', { away: 1, hb: Date.now() }).catch(() => {});
    startAwayBeat(S.code);
  } else {
    stopAwayBeat();
    S.sender.send(S.sim.snapshot());
    net.netPatch(S.code, 'meta', { away: 0, drop: 0, hb: Date.now() }).catch(() => {});
    showAway(false);
  }
}

document.addEventListener('visibilitychange', () => {
  if (!S) return;
  // Two Playwright pages share one browser, so ?qa=1 skips auto-away. Call __ss.setAway() to test it.
  if (QA) return;
  if (S.role === 'solo') {
    if (document.hidden) { S.awayPause = true; S.paused = true; }
    else if (S.awayPause && current() !== 'sPause') { S.awayPause = false; S.paused = false; }
    return;
  }
  if (S.role === 'host') setHostAway(document.hidden);
});
window.addEventListener('pagehide', (e) => {
  if (!S || S.quit || S.role !== 'host' || QA) return;
  net.netBeaconPatch(S.code, 'meta', { away: 1, drop: e.persisted ? 0 : 1, hb: Date.now() });
});
window.addEventListener('pageshow', () => {
  if (QA) return;
  if (S?.role === 'host' && !document.hidden) setHostAway(false);
});

async function tryBecomeHost(why) {
  if (!S || S.role !== 'guest' || S.claiming) return;
  const snap = S.buf.length ? S.buf[S.buf.length - 1].s : null;
  if (!snap) {
    if (why === 'stale' && performance.now() - S.lastSnapAt > 15000) leaveGame('Lost the connection to the host.');
    return;
  }
  S.claiming = true;
  try {
    const code = S.code;
    const [meta, lobby] = await Promise.all([net.netGet(code, 'meta'), net.netGet(code, 'lobby')]);
    if (!S || S.role !== 'guest') return;
    if (!meta || meta.phase === 'closed') { leaveGame('The host ended the game.'); return; }
    const hbAge = Date.now() - (meta.hb || 0);
    const hostAlive = !meta.drop && ((meta.away && hbAge < 180000) || (!meta.away && hbAge < 15000 && meta.hb));
    if (hostAlive && meta.host && meta.host !== MY_ID) { S.claiming = false; return; }
    const live = Object.entries(snap.h)
      .filter(([, h]) => !h[HI.bot])
      .map(([pid]) => pid)
      .filter((pid) => pid === MY_ID || (lobby && lobby[pid] && Date.now() - (lobby[pid].t || 0) < 20000))
      .sort();
    if (live[0] !== MY_ID) {
      S.claiming = false;
      if (performance.now() - S.lastSnapAt > 25000 && !snap.away) leaveGame('Lost the connection to the host.');
      return;
    }
    await net.netPatch(code, 'meta', { host: MY_ID, drop: 0, away: 0, hb: Date.now() });
    const confirm = await net.netGet(code, 'meta');
    if (!confirm || confirm.host !== MY_ID) { S.claiming = false; return; }
    promoteToHost(snap);
  } catch (e) { if (S) S.claiming = false; }
}

function promoteToHost(snap) {
  const sess = S; if (!sess) return;
  const roster = Object.entries(snap.h).map(([pid, row]) => ({
    pid, name: row[HI.name], h: row[HI.h], ctrl: row[HI.bot] ? 'bot' : (pid === MY_ID ? 'local' : 'remote'),
  }));
  const sim = new Sim({ runSeed: snap.seed, tower: snap.tot, roster, restore: snap });
  const mine = sim.hunters.get(MY_ID); if (mine) { mine.ctrl = 'local'; mine.bot = null; }
  sess.stopFns.forEach((f) => f()); sess.stopFns = [];
  sess.role = 'host'; sess.sim = sim; sess.claiming = false; sess.hostAway = false;
  sess.sender = net.makeSender(sess.code, 's');
  sess.lastSeen = new Map();
  for (const h of sim.hunters.values()) if (h.ctrl === 'remote') sess.lastSeen.set(h.pid, performance.now());
  attachHostNet(sess, sess.code);
  sess.sender.send(sim.snapshot());
  showAway(false);
  toast('You are hosting now. The previous host left.');
}

function demoteToGuest() {
  const sess = S; if (!sess || sess.role !== 'host' || sess.quit) return;
  stopAwayBeat();
  sess.stopFns.forEach((f) => f()); sess.stopFns = [];
  sess.sim = null; sess.hostAway = false; sess.sender = net.makeSender(sess.code, 'p/' + MY_ID);
  sess.role = 'guest'; sess.buf = []; sess.lastSnapAt = performance.now();
  attachGuestNet(sess, sess.code);
  showAway(false);
  toast('Another hunter is hosting now.');
}

// guests draw the world ~120 ms in the past, blending the two snapshots around that moment
function interpSnap(sess) {
  const buf = sess.buf; if (!buf.length) return null;
  const newest = buf[buf.length - 1].s;
  const at = performance.now() - 120;
  let a = buf[0], b = buf[buf.length - 1];
  for (let i = 0; i < buf.length - 1; i++) if (buf[i].at <= at && buf[i + 1].at >= at) { a = buf[i]; b = buf[i + 1]; break; }
  if (a === b || a.s.n !== b.s.n || b.s.n !== newest.n) return newest;
  const t = Math.max(0, Math.min(1, (at - a.at) / Math.max(1, b.at - a.at)));
  const lerp = (x, y) => x + (y - x) * t;
  const lerpAng = (x, y) => x + Math.atan2(Math.sin(y - x), Math.cos(y - x)) * t;
  const am = new Map(a.s.g.map((g) => [g[0], g]));
  const g = b.s.g.map((gb) => { const ga = am.get(gb[0]); if (!ga) return gb; const o = gb.slice(); o[2] = lerp(ga[2], gb[2]); o[3] = lerp(ga[3], gb[3]); o[4] = lerp(ga[4], gb[4]); o[5] = lerpAng(ga[5], gb[5]); return o; });
  const lm = new Map(a.s.l.map((l) => [l[0], l]));
  const l = (b.s.l || []).map((lb) => { const la = lm.get(lb[0]); if (!la) return lb; const o = lb.slice(); o[1] = lerp(la[1], lb[1]); o[2] = lerp(la[2], lb[2]); o[3] = lerp(la[3], lb[3]); o[4] = lerpAng(la[4], lb[4]); return o; });
  const h = {};
  for (const [pid, hb] of Object.entries(b.s.h)) {
    const ha = a.s.h[pid]; const o = hb.slice();
    if (ha) { o[10] = lerp(ha[10], hb[10]); o[11] = lerp(ha[11], hb[11]); o[12] = lerp(ha[12], hb[12]); o[13] = lerpAng(ha[13], hb[13]); o[14] = lerp(ha[14], hb[14]); }
    if (newest.h[pid]) for (const k of [3, 4, 5, 6, 7, 8, 16]) o[k] = newest.h[pid][k];
    h[pid] = o;
  }
  return { ...newest, g, l, h, gu: b.s.gu || [] };
}

// what this player sends: position, look and button state
function myInput() {
  return { x: r2(player.x), y: r2(player.y), z: r2(player.z), yw: r3(player.yaw), pt: r3(player.pitch), s: S.suckOn ? 1 : 0, g: S.want,
    ab: S.abSeq, bs: S.buySeq, bi: S.buyItem, rd: S.readyFor, us: S.useSeq, ui: S.useId, t: Date.now() };
}

// ---------- floor changes
function enterFloor(snap) {
  if (S.seed !== undefined && S.seed !== snap.seed) S.lastEid = 0; // the host started a new run: event ids restart
  S.seed = snap.seed;
  S.floorKey = snap.n + ':' + snap.seed;
  S.floor = S.sim ? S.sim.floor : buildFloor({ runSeed: snap.seed, n: snap.n, players: snap.np, tower: snap.tot });
  view.buildFloor(S.floor); view.elevFlow = null;
  S.explored = new Set(); S.mapOpen = false; $('#map').hidden = true;
  const mine = snap.h[MY_ID];
  const sp = S.floor.spawns[(mine ? mine[HI.slot] : 0) % 6];
  player.reset(sp.x, sp.z, sp.yaw);
  view.setGun(HUNTERS[mine ? mine[HI.h] : settings.hunter].color); view.gun.visible = true;
  S.want = -1; S.revealShown = false; S.hint = null; $('#hint').hidden = true;
  popups.clear(); particles.clear(); resetHud();
  S.stamina = 1; S.stamWait = 0; S.sprintOn = false; S.sprintFovKick = 0;
  const ub = document.getElementById('useBtn'); if (ub) ub.hidden = true;
  // one quiet line at the start of a level, nothing else
  banner(`Level ${snap.n} · ${S.floor.themeName}`, snap.n === 1 ? 'It is quiet. Head in, find creatures, cash them in at a pad.' : `Quota $${S.floor.quota}`, 4200);
  startAmbience(S.floor.type);
}

let bannerT = 0;
function banner(title, sub, ms = 3200) {
  const b = $('#banner'); b.innerHTML = `<b>${esc(title)}</b><span>${esc(sub)}</span>`; b.hidden = false;
  clearTimeout(bannerT); bannerT = setTimeout(() => { b.hidden = true; }, ms);
}

// ---------- events from the host's game: sounds, particles, popups
function nearMe(x, z, d = 18) { return Math.hypot(x - player.x, z - player.z) < d; }
function ghostPos(gid) { const o = view.ghosts.get(gid); return o ? o.mesh.position : null; }
function nameOf(pid) { const h = S.snap && S.snap.h[pid]; return h ? h[HI.name] : 'A hunter'; }
function onEvent(e) {
  const mine = e.pid === MY_ID || (e.by && (Array.isArray(e.by) ? e.by.includes(MY_ID) : e.by === MY_ID));
  switch (e.k) {
    case 'stun': { const p = ghostPos(e.gid); if (p) { particles.burst(p.x, p.y + 0.3, p.z, 0xfff27a, 12, 2.5, 0.18, 0.5, 0); if (nearMe(p.x, p.z)) sfx.stun(); } break; }
    case 'cap': {
      particles.burst(e.x, e.y, e.z, GHOSTS[e.kind].color, 30, 4, 0.25, 0.8, 0); particles.burst(e.x, e.y, e.z, 0xffd34d, 12, 3, 0.15, 0.9, 6);
      if (mine || nearMe(e.x, e.z, 10)) popups.add(`+$${e.v}`, e.x, e.y + 0.4, e.z, e.kind === 'boss' ? 'big' : '');
      if (nearMe(e.x, e.z, 25)) sfx.capture();
      if (mine) { shake.add(0.3); shake.hitStop(0.07); S.tankGlow = 1; }
      break; }
    case 'need': if (mine) { const p = ghostPos(e.gid); if (p) popups.add(`Need ${e.n} hunters!`, p.x, p.y + 0.6, p.z, 'bad', 1.4); } break;
    case 'free': { const p = ghostPos(e.gid); if (p) { popups.add('Broke free!', p.x, p.y + 0.5, p.z, 'bad'); if (nearMe(p.x, p.z)) sfx.boo(); } break; }
    case 'wind': { const p = ghostPos(e.gid); if (p && nearMe(p.x, p.z, 8)) sfx.boo(); break; }
    case 'hit':
      if (e.pid === MY_ID) { player.knock(e.dx, e.dz); shake.add(0.6); shake.hitStop(0.08); view.hurt = 1; sfx.hit(); }
      else { view.kick(e.pid, e.dx, e.dz); const o = view.hunters.get(e.pid); if (o && nearMe(o.mesh.position.x, o.mesh.position.z)) sfx.hit(); }
      break;
    case 'down': if (e.pid === MY_ID) sfx.down(); else { sfx.down(); toast(`${nameOf(e.pid)} fell. Stand by their head to bring them back.`, 2600); } break;
    case 'rev': if (e.pid === MY_ID) { sfx.revive(); toast('Back on your feet!'); } else if (nearMe(...posOf(e.pid))) sfx.revive(); break;
    case 'ab': {
      const H = HUNTERS[S.snap.h[e.pid]?.[1] ?? 0];
      if (nearMe(e.x, e.z, 22)) sfx.ability();
      if (e.a === 'strobe') { particles.burst(e.x, 1.4, e.z, 0xffffff, 40, 8, 0.3, 0.4, 0); if (nearMe(e.x, e.z, 12)) { flash('white'); sfx.strobe(); } }
      else particles.burst(e.x, 1.2, e.z, H.color, 30, 4, 0.25, 0.7, 0);
      if (e.a === 'lantern') view.showPath(player.x, player.z, 8, guideTarget(S.snap));
      break; }
    case 'in': if (nearMe(e.x, e.z, 14)) sfx.coin(); break;
    case 'padon': popups.add('Pad on', e.x, 1.6, e.z, 'mint', 1.4); sfx.ding(); break;
    case 'extract': sfx.quota(); shake.add(0.15); break;
    case 'padDone': sfx.coin(); particles.burst(e.x, 1.2, e.z, 0xffd060, 30, 3, 0.18, 0.9, 2); if (e.left > 0) banner('Pad done', `${e.left} more to go`, 2200); break;
    case 'leave': banner('Back to the van!', 'Everyone still standing, get in', 3200); sfx.roar(); break;
    case 'stir': sfx.stir(); break;
    case 'wake': { const p = ghostPos(e.gid); if (p && nearMe(p.x, p.z, 9)) sfx.boo(); break; }
    case 'depart': sfx.ding(); break;
    case 'roar': popups.add(`${e.hp} to go!`, e.x, e.y + 2, e.z, 'bad big'); sfx.roar(); shake.add(0.5); particles.burst(e.x, e.y, e.z, 0xb5ffcf, 40, 6, 0.3, 0.8, 0); break;
    case 'summon': { const p = ghostPos(e.gid); if (p && nearMe(p.x, p.z)) sfx.boo(); break; }
    case 'buy': sfx.buy(); if (S) { S.justBought = e.item; shopKey = ''; setTimeout(() => { if (S) S.justBought = null; shopKey = ''; }, 900); } break;
    case 'left': toast(`${e.name} left the game`); break;
    case 'open': if (nearMe(e.x, e.z, 10)) sfx.creak(); break;
    case 'shut': if (nearMe(e.x, e.z, 10)) sfx.creak(); break;
    case 'find': popups.add(`+$` + e.v, e.x, (e.y || 1) + 0.5, e.z, 'mint', 1.4); if (nearMe(e.x, e.z, 12)) { sfx.coin(); } break;
    case 'pop': {
      particles.burst(e.x, e.y + 0.3, e.z, 0xb98cff, 28, 3.2, 0.2, 0.7, 1);
      if (nearMe(e.x, e.z, 12)) { sfx.pop(); sfx.boo(); shake.add(0.25); }
      break;
    }
    case 'lift': sfx.ding(); break;
    case 'win': sfx.win(); break;
    case 'lose': sfx.lose(); break;
    default: break;
  }
}
function posOf(pid) { const h = S.snap && S.snap.h[pid]; return h ? [h[HI.x], h[HI.z]] : [1e9, 1e9]; }
let flashT = 0;
function flash(kind) {
  const f = $('#flashOverlay'); f.className = kind === 'red' ? 'red' : '';
  f.style.transition = 'none'; f.style.opacity = kind === 'red' ? '1' : '0.85';
  clearTimeout(flashT); flashT = setTimeout(() => { f.style.transition = 'opacity .45s'; f.style.opacity = '0'; }, 40);
}

// ---------- what am I aiming at?

const OPEN_NAME = { wardrobe: 'closet', closet: 'closet', dresser: 'drawers', fridge: 'fridge', counter: 'cabinet', chest: 'chest', locker: 'locker', crates: 'crate' };
function findUse(snap) {
  const list = (S.floor && S.floor.opens) || [];
  if (!list.length) return null;
  const a = aimVector(player.yaw, player.pitch);
  let best = null, bs = 1e9;
  for (const o of list) {
    const fr = openFront(o, 0.45);
    const dx = fr.x - player.x, dz = fr.z - player.z, d = Math.hypot(dx, dz);
    if (d > T.useRange) continue;
    const facing = (-Math.sin(player.yaw) * dx + -Math.cos(player.yaw) * dz) / (d || 1);
    if (facing < 0.25) continue;
    const sc = d - facing;
    if (sc < bs) {
      const row = (snap.op || []).find((r) => r[0] === o.id);
      const open = !!(row && row[1]);
      bs = sc; best = { id: o.id, kind: o.kind, name: OPEN_NAME[o.kind] || o.kind, open, hide: o.hide };
    }
  }
  return best;
}
function syncUseBtn(target) {
  const btn = document.getElementById('useBtn');
  if (!btn) return;
  if (!target) { btn.hidden = true; return; }
  btn.hidden = false;
  const label = document.getElementById('useText');
  if (label) label.textContent = target.open ? 'Close' : 'Open';
}

function findAim(snap) {
  const eye = { x: player.x, y: player.y + T.eye, z: player.z }, a = aimVector(player.yaw, player.pitch);
  let best = null, bestScore = 1e9;
  for (const g of snap.g) {
    const [id, ki, x, y, z, , st] = g, kind = GHOST_KINDS[ki];
    const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, d = Math.hypot(dx, dy, dz);
    if (d > T.lightRange + 2) continue;
    const ang = Math.acos(Math.min(1, (dx * a.x + dy * a.y + dz * a.z) / d));
    if (ang < T.lightCone + Math.atan2(GHOSTS[kind].size * 0.5, d) && ang + d * 0.05 < bestScore) { bestScore = ang + d * 0.05; best = { type: 'ghost', id, kind, stunned: !!(st & 1) }; }
  }
  return best;
}

// ---------- main loop
let last = performance.now(), simAcc = 0, titleT = 0;
const nozzle = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const realDt = Math.min(0.25, (now - last) / 1000); last = now; // the game clock keeps real time on slow devices
  const rawDt = Math.min(0.05, realDt);
  const sh = shake.update(rawDt, settings.shake);
  const dt = rawDt * sh.scale;
  if (!S) { titleCam(rawDt); view.render(); return; }

  // 1. advance the authoritative game (solo / host)
  if (S.sim && !S.paused && !S.hostAway) {
    simAcc += realDt;
    while (simAcc >= 1 / 30) { S.sim.setInput(MY_ID, myInput()); S.sim.step(1 / 30); simAcc -= 1 / 30; }
    if (S.role === 'host') {
      S.sendT -= rawDt;
      if (S.sendT <= 0) { S.sendT = 0.1; S.sender.send(S.sim.snapshot()); }
      for (const [pid, t] of S.lastSeen) if (now - t > 20000 && S.sim.hunters.has(pid)) { S.sim.removeHunter(pid); S.lastSeen.delete(pid); }
    }
  }
  const snap = S.sim ? S.sim.snapshot() : interpSnap(S);
  if (!snap) {
    if (S.role === 'guest' && now - S.lastSnapAt > 15000) { leaveGame('Lost the connection to the host.'); return; }
    waitingScreen(now); view.render(); return;
  }
  if (S.waitingConnect) { S.waitingConnect = false; if (current() === 'sLift' && snap.ph !== 'lift') show(null); }
  if (S.role === 'guest') {
    if (snap.away) showAway(true, 'The host stepped away', 'The game is paused until they come back.');
    else if (!$('#away').hidden && !S.claiming) showAway(false);
    const stale = now - S.lastSnapAt;
    const hbAge = Date.now() - ((S.meta && S.meta.hb) || 0);
    if (snap.away) { if ((S.meta && S.meta.drop) || hbAge > 180000 || (!(S.meta && S.meta.hb) && stale > 180000)) tryBecomeHost('stale-away'); }
    else if (stale > 12000) tryBecomeHost('stale');
  }
  S.snap = snap;
  if (S.floorKey !== snap.n + ':' + snap.seed) { if (S.result) { S.result = null; } enterFloor(snap); }

  // 2. events
  if (!S.eidPrimed) { S.eidPrimed = true; S.lastEid = S.role === 'guest' && snap.e.length ? snap.e[snap.e.length - 1].id : 0; }
  for (const e of snap.e) if (e.id > S.lastEid) { S.lastEid = e.id; onEvent(e); }

  // 3. phase screens
  phaseScreens(snap);
  const mine = snap.h[MY_ID];
  if (!mine) { view.render(); return; }
  const [, hi, , , down, cd] = mine;
  const playing = snap.ph === 'play' && !current();

  // 4. local player
  const inp = playing && input.state.enabled ? input.sample() : (input.sample(), { mx: 0, my: 0, lookDx: 0, lookDy: 0, suck: false });
  if (playing) {
    const useTarget = findUse(snap);
    syncUseBtn(useTarget);
    if (inp.use) {
      if (useTarget) { S.useSeq++; S.useId = useTarget.id; }
      else { S.mapOpen = !S.mapOpen; $('#map').hidden = !S.mapOpen; sfx.click(); }
    }
    if (inp.grab) { S.mapOpen = !S.mapOpen; $('#map').hidden = !S.mapOpen; sfx.click(); }
    if (inp.skill) {
      if (down) { /* nothing while down */ }
      else if (cd > 0) toast(`${HUNTERS[hi].abilityName} recharging: ${Math.ceil(cd)}s`, 1200);
      else { S.abSeq++; if (HUNTERS[hi].ability === 'dash') player.dash(); sfx.ability(); }
    }
    if (inp.guide) { view.showPath(player.x, player.z, 8, guideTarget(snap)); sfx.click(); }
    if (inp.jump && player.onGround && !down) sfx.jump();
  }
  S.suckOn = playing && inp.suck && !down;
  const carry = 1;
  // sprint: on a phone, drag the thumb past the large outer ring (Joystick run); on a computer, hold Shift.
  if (S.stamina == null) { S.stamina = 1; S.stamWait = 0; S.sprintOn = false; S.sprintFovKick = 0; }
  const moving = Math.abs(inp.mx) + Math.abs(inp.my) > 0.2;
  const mag = inp.stickMag || 0;
  const stickSprint = settings.joyRun && mag >= (inp.ringMul || T.sprintRing);
  const wantSprint = playing && !down && player.onGround && moving && (stickSprint || inp.runBtn);
  document.getElementById('stick')?.classList.toggle('sprint', !!(stickSprint && moving && settings.joyRun));
  const canStart = S.stamina > T.stamRestart;
  S.sprintOn = !!(wantSprint && (S.sprintOn ? S.stamina > 0 : canStart));
  if (S.sprintOn) {
    S.stamina = Math.max(0, S.stamina - dt / T.stamTime);
    S.stamWait = T.stamWait;
    if (S.stamina <= 0) S.sprintOn = false;
  } else if (playing) {
    if (S.stamWait > 0) S.stamWait -= dt;
    else S.stamina = Math.min(1, S.stamina + dt / T.stamRegen);
  }
  syncStaminaUI();
  const mul = (1 + 0.1 * (snap.up.shoes || 0)) * (S.sprintOn ? T.sprintMul : 1);
  if (snap.ph === 'play') player.update(dt, inp, S.floor, { speedMul: mul, down: !!down, carry, jump: inp.jump });
  if (S.role === 'guest') { S.sendT -= rawDt; if (S.sendT <= 0) { S.sendT = 1 / 12; S.sender.send(myInput()); } }

  // 5. camera, gun, flashlight
  const cam = view.camera;
  const bob = settings.bob && player.onGround ? Math.sin(player.bob) * 0.045 * Math.min(1, player.moving) : 0;
  // while down you see from your own head lying on the floor
  const myHead = down ? snap.l.find((l) => LOOT_KINDS[l[8]] === 'head' && l[11] === MY_ID) : null;
  if (myHead) cam.position.set(myHead[1], myHead[2] + 0.12, myHead[3]);
  else cam.position.set(player.x + sh.x, player.y + (down ? 0.45 : T.eye) + bob + sh.y, player.z);
  cam.rotation.set(player.pitch, player.yaw, sh.roll + (down ? 0.35 : 0));
  const wantFov = viewFov() + (S.sprintFovKick || 0);
  S.sprintFovKick = (S.sprintFovKick || 0) + (((S.sprintOn && playing) ? T.sprintFovKick : 0) - (S.sprintFovKick || 0)) * Math.min(1, dt * 8);
  if (Math.abs(cam.fov - wantFov) > 0.05) { cam.fov = wantFov; cam.updateProjectionMatrix(); }
  const g = view.gun;
  g.visible = !down && snap.ph === 'play';
  const sway = Math.sin(player.bob * 0.5) * 0.012 * Math.min(1, player.moving);
  const jit = S.suckOn ? 0.008 : 0;
  g.position.set(0.26 + sway + (Math.random() - 0.5) * jit, -0.25 + Math.abs(sway) * 0.6 + (Math.random() - 0.5) * jit, -0.55 + (S.suckOn ? 0.02 : 0));
  g.rotation.set(inp.lookDy * 0.6, inp.lookDx * 0.6, 0);
  S.tankGlow = Math.max(0, (S.tankGlow || 0) - rawDt * 1.5);
  g.userData.tank.material.emissiveIntensity = 0.6 + S.tankGlow * 3 + (S.suckOn ? 0.4 : 0);
  view.flash.visible = !down;
  view.flash.intensity = 16 * (1 + (snap.up.beam || 0) * 0.12);
  // Bright lamp still reaches farther; the wider cone and soft edge stay at the new base (no extra depth from the width change)
  if (!S.flashHold) {
    view.flash.distance = T.flashDistance + (snap.up.lamp || 0) * 4;
    view.flash.angle = T.flashAngle + (snap.up.lamp || 0) * 0.03;
    view.flash.penumbra = T.flashPenumbra;
    view.flash.decay = T.flashDecay;
  }
  g.userData.noz.getWorldPosition(nozzle);

  // 6. world + effects
  const aim = playing ? findAim(snap) : null; S.aim = aim;
  view.sync(snap, MY_ID, dt, now / 1000, {});
  trackExplored(snap);
  suckFx(snap, dt);
  cueGhosts(snap, dt);
  view.updatePath(rawDt);
  if (snap.rv > 0 && !S.revealShown) { S.revealShown = true; view.showPath(player.x, player.z, 8, guideTarget(snap)); }
  if (snap.rv <= 0) S.revealShown = false;
  particles.update(dt);
  popups.update(rawDt, view.w, view.h);
  setHum(S.suckOn, Math.min(1, snap.g.filter((x) => x[6] & 2).length ? 1 : 0.3));

  // 7. HUD
  updateTopBar(snap, S.floor, MY_ID);
  updateAim(aim ? { type: aim.type, html: aimText(aim) } : null);
  updateLabels(view, snap, MY_ID, S.floor, view.w, view.h);
  $('#bMap').classList.toggle('holding', !!S.mapOpen);
  if (S.mapOpen) drawMap($('#mapC'), S.floor, S.explored, snap, MY_ID, player);
  $('#depart').hidden = !(snap.dep > 0 && snap.ph === 'play');
  if (snap.dep > 0) $('#depart').textContent = `Driving off in ${Math.max(1, Math.ceil(2.5 - snap.dep))}…`;
  setDanger(snap.ph === 'play' ? snap.dg || 0 : 0, !!snap.lv);
  view.render(now / 1000);
}

function titleCam(dt) {
  titleT += dt * 0.08;
  const f = backdrop, cx = f.worldW / 2, cz = f.worldD / 2;
  view.camera.position.set(cx + Math.cos(titleT) * 5, 1.7, cz + Math.sin(titleT) * 5);
  view.camera.rotation.set(-0.08, -titleT + Math.PI / 2 + Math.PI, 0);
}
function waitingScreen() { if (!S) return; S.waitingConnect = true; if (!$('#sLift').hidden) return; show('sLift'); $('#liftTitle').textContent = 'Connecting…'; $('#liftText').textContent = 'Waiting for the host’s game.'; }

// vacuum particles: dust flies into my nozzle, ghosts stream in while being sucked
function suckFx(snap, dt) {
  if (S.suckOn) {
    const a = aimVector(player.yaw, player.pitch), cam = view.camera.position;
    for (let i = 0; i < 3; i++) {
      const d = 1.5 + Math.random() * 4, s = d * 0.35;
      particles.stream(cam.x + a.x * d + (Math.random() - 0.5) * s, cam.y + a.y * d + (Math.random() - 0.5) * s, cam.z + a.z * d + (Math.random() - 0.5) * s, nozzle, 0xd8f7ff, 0.07);
    }
  }
  for (const gs of snap.g) {
    if (!(gs[6] & 2)) continue;
    const o = view.ghosts.get(gs[0]); if (!o) continue;
    const p = o.mesh.position, col = GHOSTS[GHOST_KINDS[gs[1]]].color;
    if (S.suckOn && Math.hypot(p.x - player.x, p.z - player.z) < T.suckRange + 1) for (let i = 0; i < 2; i++) particles.stream(p.x + (Math.random() - 0.5) * 0.5, p.y + (Math.random() - 0.5) * 0.5, p.z + (Math.random() - 0.5) * 0.5, nozzle, col, 0.16);
  }
  if (!S.suckOn) particles.fadeStreams(nozzle, dt);
  for (const o of view.hunters.values()) {
    if (!o.suck || Math.random() > 0.5) continue;
    const m = o.mesh, f = -Math.sin(m.rotation.y), fz = -Math.cos(m.rotation.y);
    const tgt = { x: m.position.x + f * 0.75, y: m.position.y + 0.95, z: m.position.z + fz * 0.75 };
    const d = 1.5 + Math.random() * 3;
    particles.stream(tgt.x + f * d + (Math.random() - 0.5), tgt.y + (Math.random() - 0.5), tgt.z + fz * d + (Math.random() - 0.5), tgt, 0xd8f7ff, 0.07);
  }
}

// where the guide trail points: the active pad, else the nearest pad still to fill, else the van
function guideTarget(snap) {
  const f = S.floor; if (!f || !snap) return null;
  if (snap.lv) return { x: f.elevator.x, z: f.elevator.z };
  const st = new Map((snap.pd || []).map((q) => [q[0], q[1]]));
  const act = f.pads.find((p) => st.get(p.id) === 1 || st.get(p.id) === 2);
  if (act) return act;
  let best = null, bd = 1e9;
  for (const p of f.pads) if (!st.get(p.id)) { const d = Math.hypot(p.x - player.x, p.z - player.z); if (d < bd) { bd = d; best = p; } }
  return best || { x: f.elevator.x, z: f.elevator.z };
}
// rooms you have seen go on the map
function trackExplored(snap) {
  const f = S.floor; if (!f || !S.explored) return;
  const S2 = f.S;
  for (const r of f.rooms) if (player.x > r.x0 - 0.5 && player.x < r.x0 + S2 + 0.5 && player.z > r.z0 - 0.5 && player.z < r.z0 + S2 + 0.5) S.explored.add(r.id);
  // teammates explore for you too
  for (const h of Object.values(snap.h)) for (const r of f.rooms) if (h[HI.x] > r.x0 && h[HI.x] < r.x0 + S2 && h[HI.z] > r.z0 && h[HI.z] < r.z0 + S2) S.explored.add(r.id);
}

// ---------- lift, shop and result screens
function phaseScreens(snap) {
  const ph = snap.ph;
  if (ph === S.phase && ph !== 'shop') return;
  const prev = S.phase; S.phase = ph;
  if (ph === 'play') {
    if (['sLift', 'sShop', 'sResult'].includes(current())) { show(null); $('#hud').hidden = false; input.state.enabled = true; }
    return;
  }
  input.state.enabled = false; input.unlock(); input.reset(); setHum(false); setGhostNear(0);
  $('#hud').hidden = true; $('#toast').hidden = true;
  if (ph === 'lift') {
    const lf = snap.lf;
    show('sLift');
    $('#liftTitle').textContent = `${lf ? lf.name : 'Level'} cleared!`;
    $('#liftText').textContent = lf ? `Cashed in $${lf.collected} (quota $${lf.quota}${lf.bonus ? `, $${lf.bonus} extra` : ''}). Team bank: $${snap.gold}. Driving to the depot…` : 'Driving…';
  } else if (ph === 'shop') {
    if (prev !== 'shop') { S.readyFor = 0; show('sShop'); S.shopBusyUntil = 0; }
    renderShopScreen(snap);
  } else if (ph === 'win' || ph === 'lose') showResult(snap);
}

let shopKey = '';
function renderShopScreen(snap) {
  const busy = performance.now() < (S.shopBusyUntil || 0);
  const humans = Object.values(snap.h).filter((h) => !h[HI.bot]);
  const ready = humans.filter((h) => h[HI.ready] === snap.n + 1).length;
  $('#shopTimer').textContent = `${snap.shopT}s left · ${ready}/${humans.length} ready`;
  const key = JSON.stringify([snap.gold, snap.up, busy, S.readyFor, S.justBought, Object.values(snap.h).map((h) => h[HI.ready])]);
  if (key === shopKey) return; shopKey = key;
  const bank = $('#shopBank');
  if (bank.textContent !== '$' + snap.gold) { bank.textContent = '$' + snap.gold; bank.classList.remove('flash'); void bank.offsetWidth; bank.classList.add('flash'); }
  else bank.textContent = '$' + snap.gold;
  $('#shopNote').textContent = `Next: level ${snap.n + 1} of ${snap.tot}. Upgrades help the whole team.`;
  renderShop($('#shopItems'), { gold: snap.gold, up: snap.up, busy, flash: S.justBought, onBuy: (id) => { S.buySeq++; S.buyItem = id; S.shopBusyUntil = performance.now() + 500; sfx.click(); setTimeout(() => { shopKey = ''; }, 520); } });
  $('#shopReadyText').textContent = S.readyFor === snap.n + 1 ? 'Waiting for friends…' : 'Next level';
  $('#shopReady').disabled = S.readyFor === snap.n + 1;
}
$('#shopReady').onclick = () => { if (!S || !S.snap) return; S.readyFor = S.snap.n + 1; sfx.click(); shopKey = ''; };

const LOSE_TEXT = { down: 'The whole crew fell.' };
function showResult(snap) {
  const r = snap.res; if (!r) return;
  S.result = r;
  show('sResult');
  $('#resTitle').textContent = r.win ? 'Run complete!' : `Run over on level ${r.n}`;
  $('#resText').textContent = r.win ? `All ${snap.tot} levels cleared with $${r.gold} in the bank.` : `${LOSE_TEXT[r.reason] || ''} Bank: $${r.gold}.`;
  $('#resTable').innerHTML = '<tr><th>Hunter</th><th>Bagged</th><th>Worth</th></tr>' +
    r.stats.map((s) => `<tr><td><span class="dot" style="--c:${HUNTERS[s.h].css}"></span>${esc(s.name)}</td><td>${s.caught}</td><td>$${Math.round(Math.max(0, s.hauled))}</td></tr>`).join('');
  $('#resAgain').hidden = S.role === 'guest';
  $('#resText').textContent += S.role === 'guest' ? ' The host can start another run.' : '';
}
$('#resMenu').onclick = () => leaveGame();
$('#resAgain').onclick = () => {
  if (!S || !S.sim) return;
  sfx.click();
  const roster = [...S.sim.hunters.values()].map((h) => ({ pid: h.pid, name: h.name, h: h.h, ctrl: h.ctrl }));
  const seed = (Math.random() * 1e9) | 0;
  S.sim = new Sim({ runSeed: seed, tower: S.sim.tower, roster });
  S.floorKey = ''; S.lastEid = -1; S.eidPrimed = false; S.phase = 'play'; S.readyFor = 0; S.abSeq = 0; S.buySeq = 0; S.startedAt = performance.now();
  if (S.role === 'host') net.netPatch(S.code, 'meta', { seed }).catch(() => {});
  show(null); input.state.enabled = true;
};

document.getElementById('loading').remove();
show('sMenu');
requestAnimationFrame(frame);

// test hooks, only with ?qa=1 in the address
if (QA) {
  window.__ss = {
    state: () => S && S.snap && { role: S.role, ph: S.snap.ph, n: S.snap.n, col: S.snap.col, quota: S.floor && S.floor.quota, me: MY_ID, x: player.x, z: player.z, bag: S.snap.bg, pads: S.snap.pd, lv: S.snap.lv, lt: S.snap.lt, quiet: S.snap.qt, ghosts: S.snap.g.length, loot: S.snap.l.length, players: Object.keys(S.snap.h).length, gold: S.snap.gold, code: S.code },
    lobbyCode: () => L && L.code,
    toElevator: () => { const e = S.floor.elevator; player.x = e.x; player.z = e.z; },
    toVan: () => { const e = S.floor.elevator; player.x = e.x; player.z = e.z; },
    openShop: (gold) => { if (!S || !S.sim) return false; const sim = S.sim; if (gold != null) sim.gold = gold; sim.phase = 'shop'; sim.shopT = 45; return true; },
    settings: () => ({ sensMouse: settings.sensMouse, sensTouch: settings.sensTouch, invertY: settings.invertY, fov: settings.fov, joyRun: settings.joyRun }),
    setJoyRun: (on) => { settings.joyRun = !!on; saveSettings(); syncSettingsUI(); return settings.joyRun; },
    opens: () => ((S.floor && S.floor.opens) || []).map((o) => {
      const st = S.sim && S.sim.opens && S.sim.opens.get(o.id);
      const row = ((S.snap && S.snap.op) || []).find((r) => r[0] === o.id);
      return { id: o.id, kind: o.kind, hide: o.hide, ghostKind: o.ghostKind, bonus: o.bonus, x: o.x, z: o.z, rot: o.rot, w: o.w, d: o.d, h: o.h, start: o.start, dist: o.dist, open: !!(st ? st.open : row && row[1]), popped: !!(st ? st.popped : row && row[2]) };
    }),
    gotoOpen: (hide = 'ghost') => {
      const list = (S.floor && S.floor.opens) || [];
      const o = list.find((x) => x.hide === hide) || list.find((x) => x.hide === 'ghost') || list[0];
      if (!o) return null;
      const fr = openFront(o, 1.15);
      window.__ss.walkTo(fr.x, fr.z);
      window.__ss.look(Math.atan2(-(o.x - fr.x), -(o.z - fr.z)), -0.12);
      return { id: o.id, kind: o.kind, hide: o.hide, ghostKind: o.ghostKind, front: fr };
    },
    useOpen: (id) => { S.useSeq++; S.useId = id; return S.useId; },

    setFov: (v) => { settings.fov = clamp(v, 60, 110, 75); saveSettings(); syncSettingsUI(); return settings.fov; },
    stam: () => ({ stamina: S.stamina, sprintOn: S.sprintOn, fov: view.camera.fov, want: viewFov(), stickMag: input.state.stickMag, joyRun: settings.joyRun }),
    flash: () => ({ angle: view.flash.angle, penumbra: view.flash.penumbra, distance: view.flash.distance, decay: view.flash.decay, intensity: view.flash.intensity, lamp: (S.snap && S.snap.up && S.snap.up.lamp) || 0 }),
    setFlash: (opts = {}) => {
      S.flashHold = opts.hold !== false && (opts.angle != null || opts.penumbra != null || opts.distance != null || opts.decay != null);
      if (opts.hold === false) S.flashHold = false;
      if (opts.angle != null) view.flash.angle = opts.angle;
      if (opts.penumbra != null) view.flash.penumbra = opts.penumbra;
      if (opts.distance != null) view.flash.distance = opts.distance;
      if (opts.decay != null) view.flash.decay = opts.decay;
      return window.__ss.flash();
    },
    setLamp: (n) => { if (!S.sim) return false; S.sim.up.lamp = Math.max(0, Math.min(3, n | 0)); return S.sim.up.lamp; },
    showStick: (mag = 1, at = null) => {
      const el = document.getElementById('stick'), knob = document.getElementById('knob');
      if (!el || !knob) return null;
      const R = 56;
      const x0 = at && at.x != null ? at.x : 24;
      const y0 = at && at.y != null ? at.y : window.innerHeight - 24;
      const p = input.placeStick(x0, y0);
      const ring = p.r / R;
      const L = Math.min(Math.max(0, mag) * R, p.r);
      el.classList.add('on');
      el.classList.toggle('edge', mag >= ring);
      knob.style.transform = `translate(calc(-50% + 0px), calc(-50% + ${-L}px))`;
      input.state.stickMag = mag;
      input.state.ringMul = ring;
      input.state.mx = 0; input.state.my = mag > 0 ? 1 : 0;
      input.state.touch = true;
      const rr = document.getElementById('sprintRing').getBoundingClientRect();
      return { mag, ring, r: p.r, x: p.x, y: p.y, sprint: mag >= ring, ringBox: { l: rr.left, t: rr.top, r: rr.right, b: rr.bottom, w: rr.width, h: rr.height } };
    },
    openGuide: () => { openGuide(); return true; },

    streams: () => particles.streamCount(),
    testStreams: () => {
      const tgt = { x: 0, y: 1, z: 0 };
      for (let i = 0; i < 40; i++) particles.stream(0, 1, 2, tgt, 0xffffff, 0.1);
      const mid = particles.streamCount();
      let steps = 0;
      while (particles.streamCount() > 0 && steps < 50) { particles.fadeStreams(tgt, 0.016); particles.update(0.016); steps++; }
      return { mid, after: particles.streamCount(), ms: steps * 16 };
    },

    toPad: () => { const t = guideTarget(S.snap); if (t) { player.x = t.x; player.z = t.z; } return t; },
    skipQuiet: () => { if (!S.sim) return false; const sim = S.sim; sim.levelT = Math.max(sim.levelT, sim.quiet); sim.spawnT = 0; return true; },
    spawnAll: () => { if (!S.sim) return 0; const sim = S.sim; sim.levelT = Math.max(sim.levelT, sim.quiet); let k = 0; sim.forceSpawn = true; while (sim.qi < sim.queue.length && k++ < 30) { sim.spawnT = 0; sim.stepRespawn(0.001); } sim.forceSpawn = false; return sim.ghosts.length; },
    map: (on) => { S.mapOpen = !!on; $('#map').hidden = !on; },
    look: (yaw, pitch) => { player.yaw = yaw; player.pitch = pitch; },
    bagAll: () => { if (!S.sim) return false; const sim = S.sim, by = [...sim.hunters.keys()].slice(0, 1); for (const g of [...sim.ghosts]) { if (g.gone) continue; g.byList = by; g.hp = 1; sim.captureGhost(g); } sim.ghosts = sim.ghosts.filter((g) => !g.gone); return Math.round(sim.bag); },
    jars: () => S.snap.l.map((l) => ({ id: l[0], x: l[1], y: l[2], z: l[3], value: l[5], kind: LOOT_KINDS[l[8]], ghost: GHOST_KINDS[l[9]], crack: l[10], inZone: l[7] })),
    haul: () => { const t = guideTarget(S.snap); if (t) { player.x = t.x; player.z = t.z; } return t; },
    faceNearest: (kind) => { const list = kind === 'loot' ? S.snap.l.map((l) => [l[1], l[2], l[3]]) : S.snap.g.map((g) => [g[2], g[3], g[4]]); if (!list.length) return false; list.sort((a, b) => Math.hypot(a[0] - player.x, a[2] - player.z) - Math.hypot(b[0] - player.x, b[2] - player.z)); const [x, y, z] = list[0]; const dx = x - player.x, dz = z - player.z; player.yaw = Math.atan2(-dx, -dz); player.pitch = Math.atan2(y - (player.y + T.eye), Math.hypot(dx, dz)); return Math.hypot(dx, dz); },
    walkTo: (x, z) => { player.x = x; player.z = z; },
    pathTo: (x, z) => { const ff = flowField(S.floor, x, z), pts = []; let px = player.x, pz = player.z; for (let i = 0; i < 800; i++) { const d = flowDir(S.floor, ff, px, pz); if (!d || d.at) break; px += d.x * 0.25; pz += d.z * 0.25; if (i % 4 === 3) pts.push([px, pz]); } return pts; },
    pos: () => ({ x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch }),
    elevator: () => S.floor.elevator,
    sim: () => S && S.sim,
    setAway: (on) => { if (S && S.role === 'host') setHostAway(!!on); else if (S) { S.paused = !!on; S.awayPause = !!on; } },
    role: () => S && S.role,
    meta: () => S && S.meta,
  };
}
