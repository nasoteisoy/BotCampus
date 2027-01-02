// Trooper Legion — main controller: lobby, 1000-pt army builder, 3D battle HUD, tap-to-learn cards, and online sync.
import {
  BUDGET, MAX_UNITS, FACTIONS, UNIT_CLASSES, CLASS_BY_ID, TERRAIN,
  emptyRoster, starterRoster, validateRoster, unitIconSvg, terrainIconSvg,
} from './data.js?v=r1';
import {
  createBattleState, unitAt, unitById, getReachableTiles, getAttackableTargets,
  calcShotPreview, applyMove, applyAttack, applySelfOrAllySpecial, endTurn,
} from './sim.js?v=r1';
import { buildAiRoster, stepAiUnit } from './ai.js?v=r1';
import { SoundFX } from './audio.js?v=r1';
import { BattleWorld } from './world.js?v=r1';
import { FBNet } from './net.js?v=r1';

const $ = id => document.getElementById(id);
const sfx = new SoundFX();

const app = {
  mode: 'menu', // 'menu' | 'solo' | 'online'
  faction: 'legion',
  roster: starterRoster(),
  state: null,
  mySide: 'p1',
  selectedId: null,
  actionMode: 'move', // 'move' | 'attack' | 'special'
  pendingShot: null, // { shooterId, targetId, useSpecial, preview, isHeal }
  busy: false,
  online: null, // { id, role, name, hostFaction, pollTimer, seq, queue, ack, lastAnimSeq }
  world: null,
};

function toast(msg, ms = 2200) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), ms);
}

function speakText(text) {
  try {
    if (!('speechSynthesis' in window)) { toast('Read aloud not supported here'); return; }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.02;
    window.speechSynthesis.speak(u);
  } catch {
    toast('Read aloud unavailable');
  }
}

function showScreen(name) {
  $('menuScreen').classList.toggle('active', name === 'menu');
  $('builderScreen').classList.toggle('active', name === 'builder');
  $('battleHud').classList.toggle('active', name === 'battle');
  if (name === 'battle' && app.world) app.world.resize();
}

function openModal(html) {
  $('modalCard').innerHTML = html;
  $('modalBackdrop').classList.add('open');
}

function closeModal() {
  $('modalBackdrop').classList.remove('open');
  try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch {}
}

$('modalBackdrop').addEventListener('click', e => {
  if (e.target === $('modalBackdrop') && !app.onlineWaiting) closeModal();
});

// Tap-to-learn Info Card (unit class or live unit or terrain tile)
function showUnitInfoCard(clsId, faction, liveUnit = null) {
  const def = CLASS_BY_ID[clsId];
  const name = def.names[faction] || def.role;
  const desc = def.desc[faction];
  const color = liveUnit ? (liveUnit.side === app.mySide ? '#3b82f6' : '#ef4444') : '#3b82f6';
  const hpText = liveUnit ? `${liveUnit.hp}/${liveUnit.maxHp} HP` : `${def.hp} HP`;
  const speech = `${name}. ${desc} For you: ${def.forYou} Against you: ${def.againstYou} Special ability: ${def.special.name}. ${def.special.desc}`;

  openModal(`
    <div class="row-between" style="margin-bottom:10px">
      <div class="row">
        <div class="unit-icon" style="width:48px;height:48px">${unitIconSvg(clsId, color)}</div>
        <div>
          <strong style="font-size:17px">${name}</strong>
          <div style="font-size:12px;color:var(--muted)">${def.role} &bull; ${def.cost} pts${def.vehicle ? ' &bull; Vehicle' : ''}</div>
        </div>
      </div>
      <button type="button" class="btn btn-sm" id="mSpeak">&#128266; Read</button>
    </div>
    <p style="margin:0 0 8px;font-size:14px">${desc}</p>
    <div class="info-for"><strong>For you:</strong> ${def.forYou}</div>
    <div class="info-against"><strong>Against you:</strong> ${def.againstYou}</div>
    <div class="card" style="padding:10px;margin:8px 0;background:#10131e">
      <div style="font-size:12px;color:var(--muted)">Stats</div>
      <div style="font-size:13px;font-weight:700;margin-top:2px">${hpText} &bull; Move ${def.move} &bull; Range ${def.range} &bull; Dmg ${def.damage} &bull; Acc ${def.acc}%</div>
      <div style="font-size:12px;color:var(--gold);margin-top:6px"><strong>Special — ${def.special.name}:</strong> ${def.special.desc}</div>
    </div>
    <button type="button" class="btn btn-gold" style="width:100%" id="mClose">Got it</button>
  `);
  $('mSpeak').onclick = () => speakText(speech);
  $('mClose').onclick = closeModal;
}

function showTerrainInfoCard(tId) {
  const t = TERRAIN[tId] || TERRAIN.open;
  const speech = `${t.name}. ${t.desc} For you: ${t.forYou} Against you: ${t.againstYou}`;
  openModal(`
    <div class="row-between" style="margin-bottom:10px">
      <div class="row">
        <div class="unit-icon" style="width:48px;height:48px">${terrainIconSvg(tId)}</div>
        <div>
          <strong style="font-size:17px">${t.name}</strong>
          <div style="font-size:12px;color:var(--muted)">${t.short}</div>
        </div>
      </div>
      <button type="button" class="btn btn-sm" id="mSpeak">&#128266; Read</button>
    </div>
    <p style="margin:0 0 8px;font-size:14px">${t.desc}</p>
    <div class="info-for"><strong>For you:</strong> ${t.forYou}</div>
    <div class="info-against"><strong>Against you:</strong> ${t.againstYou}</div>
    <button type="button" class="btn btn-gold" style="width:100%" id="mClose">Got it</button>
  `);
  $('mSpeak').onclick = () => speakText(speech);
  $('mClose').onclick = closeModal;
}

function showHelpCard() {
  const speech = 'Trooper Legion battle guide. Blue is you. Red is the enemy. Green is heal or good. Gold is your goal and the enemy commander. Tap your unit to move on blue rings, then tap an enemy on a red ring to check hit chance and fire. Defeat the enemy Commander or all enemy units to win.';
  openModal(`
    <div class="row-between" style="margin-bottom:8px">
      <strong style="font-size:17px">Battle Guide</strong>
      <button type="button" class="btn btn-sm" id="mSpeak">&#128266; Read</button>
    </div>
    <p style="margin:0 0 8px;font-size:13px">Each turn, every unit can <strong>Move</strong> and <strong>Attack</strong> (or use its <strong>Special</strong>).</p>
    <div class="col" style="gap:6px;margin-bottom:12px;font-size:13px">
      <div><span class="pill pill-blue">Blue</span> Your units &amp; legal move tiles</div>
      <div><span class="pill pill-red">Red</span> Enemy units &amp; attack targets</div>
      <div><span class="pill pill-green">Green</span> Healing &amp; buffs</div>
      <div><span class="pill pill-gold">Gold</span> Enemy Commander (goal) &amp; hit preview</div>
    </div>
    <p style="margin:0 0 12px;font-size:12px;color:var(--muted)">Tap any unit or ground tile to learn what it does. Defeat the enemy Commander or all enemy units to win!</p>
    <button type="button" class="btn btn-gold" style="width:100%" id="mClose">Got it</button>
  `);
  $('mSpeak').onclick = () => speakText(speech);
  $('mClose').onclick = closeModal;
}

// ---------- MENU & LOBBY ----------
$('factionPick').addEventListener('click', e => {
  const btn = e.target.closest('.faction-btn');
  if (!btn) return;
  sfx.click();
  app.faction = btn.dataset.faction;
  document.querySelectorAll('.faction-btn').forEach(b => b.classList.toggle('selected', b.dataset.faction === app.faction));
});

function checkLocalSave() {
  try {
    const raw = localStorage.getItem('tl_solo_save');
    $('btnResumeLocal').style.display = raw ? 'inline-flex' : 'none';
  } catch {
    $('btnResumeLocal').style.display = 'none';
  }
}

$('btnResumeLocal').onclick = () => {
  sfx.click();
  try {
    const saved = JSON.parse(localStorage.getItem('tl_solo_save') || 'null');
    if (!saved || !saved.units) { toast('No saved battle found'); return; }
    app.mode = 'solo';
    app.mySide = 'p1';
    app.state = saved;
    startBattleView();
  } catch {
    toast('Could not load save');
  }
};

$('btnPlayAi').onclick = () => {
  sfx.click();
  app.mode = 'solo';
  app.online = null;
  app.mySide = 'p1';
  openBuilder();
};

async function refreshLobby() {
  const box = $('openBattlesList');
  box.innerHTML = '<div style="color:var(--muted);font-size:13px">Loading open battles...</div>';
  try {
    const list = await FBNet.listGames();
    if (!list.length) {
      box.innerHTML = '<div style="color:var(--muted);font-size:13px">No open battles yet. Tap Host Open Battle above!</div>';
      return;
    }
    box.innerHTML = '';
    for (const g of list) {
      const div = document.createElement('div');
      div.className = 'open-item';
      const fName = FACTIONS[g.hostFaction]?.short || 'Legion';
      const statusBadge = g.status === 'saved'
        ? '<span class="pill pill-gold">Saved</span>'
        : (g.status === 'playing' ? '<span class="pill pill-blue">Playing</span>' : '<span class="pill pill-green">Open</span>');
      div.innerHTML = `
        <div>
          <div style="font-weight:700;font-size:14px">${g.hasPassword ? '&#128274; ' : ''}${escapeHtml(g.name || 'Battle')}</div>
          <div style="font-size:12px;color:var(--muted)">Host: ${fName}</div>
        </div>
        <div class="row">${statusBadge}<span class="btn btn-sm btn-blue">Join</span></div>
      `;
      div.onclick = () => promptJoinBattle(g);
      box.appendChild(div);
    }
  } catch {
    box.innerHTML = '<div style="color:var(--muted);font-size:13px">Online lobby unavailable right now. Play vs AI anytime!</div>';
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

$('btnRefreshLobby').onclick = () => { sfx.click(); refreshLobby(); };

$('btnHostOnline').onclick = async () => {
  sfx.click();
  const name = $('hostNameInput').value.trim() || 'Mesa Clash';
  const password = $('hostPassInput').value.trim();
  try {
    toast('Creating battle...');
    const created = await FBNet.createGame({ name, password, hostFaction: app.faction });
    app.mode = 'online';
    app.mySide = 'p1';
    app.online = {
      id: created.id,
      role: 'host',
      name: created.name,
      hostFaction: app.faction,
      pollTimer: null,
      seq: 0,
      queue: [],
      ack: 0,
      lastAnimSeq: 0,
    };
    openBuilder();
  } catch (err) {
    toast('Could not host: ' + (err.message || 'Network error'));
  }
};

function promptJoinBattle(g) {
  sfx.click();
  if (!g.hasPassword) {
    doJoinBattle(g.id, '');
    return;
  }
  openModal(`
    <strong style="font-size:16px">Password for ${escapeHtml(g.name)}</strong>
    <input id="joinPwIn" class="input" type="password" placeholder="Enter password" style="margin:10px 0" />
    <div class="row">
      <button type="button" class="btn grow" id="mCancel">Cancel</button>
      <button type="button" class="btn btn-blue grow" id="mJoin">Join</button>
    </div>
  `);
  $('mCancel').onclick = closeModal;
  $('mJoin').onclick = () => {
    const pw = $('joinPwIn').value.trim();
    closeModal();
    doJoinBattle(g.id, pw);
  };
}

async function doJoinBattle(gameId, password) {
  try {
    toast('Joining battle...');
    const res = await FBNet.joinGame(gameId, password);
    app.mode = 'online';
    app.mySide = res.role === 'host' ? 'p1' : 'p2';
    app.faction = res.role === 'host' ? res.hostFaction : (res.hostFaction === 'legion' ? 'host' : 'legion');
    app.online = {
      id: res.id,
      role: res.role,
      name: res.name,
      hostFaction: res.hostFaction,
      pollTimer: null,
      seq: 0,
      queue: [],
      ack: res.ack || 0,
      lastAnimSeq: 0,
    };
    if (res.phase === 'battle' && (res.state || res.saved)) {
      app.state = res.state || res.saved;
      app.online.lastAnimSeq = app.state.animSeq || 0;
      startBattleView();
      startOnlineBattlePoll();
    } else {
      openBuilder();
    }
  } catch (err) {
    toast(err.message || 'Could not join');
  }
}

// ---------- 1000-POINT ARMY BUILDER ----------
function openBuilder() {
  showScreen('builder');
  $('builderTitle').textContent = `${FACTIONS[app.faction].name} Army`;
  $('btnStartBattle').textContent = app.mode === 'online' ? 'Ready!' : 'Start Battle';
  renderBuilder();
}

function renderBuilder() {
  const v = validateRoster(app.roster);
  $('budgetText').textContent = `${v.left} pts left`;
  $('budgetFill').style.width = Math.min(100, Math.round((v.cost / BUDGET) * 100)) + '%';
  $('budgetFill').style.background = v.cost > BUDGET ? 'var(--red)' : 'var(--gold)';
  $('unitCountText').textContent = `${v.count} / ${MAX_UNITS} units`;

  const cmdN = app.roster.cmd | 0;
  const infN = app.roster.inf | 0;
  $('reqRow').innerHTML = `
    <span class="req-chip ${cmdN === 1 ? 'met' : ''}">Commander ${cmdN}/1</span>
    <span class="req-chip ${infN >= 4 ? 'met' : ''}">Infantry ${infN}/4+</span>
  `;

  const grid = $('rosterGrid');
  grid.innerHTML = '';
  for (const c of UNIT_CLASSES) {
    const n = app.roster[c.id] | 0;
    const canAdd = n < c.max && v.left >= c.cost && v.count < MAX_UNITS;
    const canSub = n > 0;
    const card = document.createElement('div');
    card.className = 'unit-card';
    card.innerHTML = `
      <div class="unit-icon" data-info="${c.id}" title="Tap for info">${unitIconSvg(c.id, '#3b82f6')}</div>
      <div class="unit-meta">
        <div class="unit-name">
          <span>${c.names[app.faction]}</span>
          <span class="pill pill-gold">${c.cost} pts</span>
        </div>
        <div class="unit-stats">HP ${c.hp} &bull; Mov ${c.move} &bull; Rng ${c.range} &bull; Dmg ${c.damage}${c.min ? ` &bull; Req ${c.min}${c.max === 1 ? '' : '+'}` : ''}</div>
      </div>
      <div class="qty-box">
        <button type="button" class="btn btn-sm" data-sub="${c.id}" ${canSub ? '' : 'disabled'}>&minus;</button>
        <span class="qty-val" data-qty="${c.id}">${n}</span>
        <button type="button" class="btn btn-sm btn-blue" data-add="${c.id}" ${canAdd ? '' : 'disabled'}>+</button>
      </div>
    `;
    grid.appendChild(card);
  }

  const startBtn = $('btnStartBattle');
  startBtn.disabled = !v.ok;
  startBtn.title = v.ok ? 'Start battle' : v.errors.join(', ');
}

$('rosterGrid').addEventListener('click', e => {
  const addBtn = e.target.closest('[data-add]');
  const subBtn = e.target.closest('[data-sub]');
  const infoBtn = e.target.closest('[data-info]');
  if (addBtn) {
    sfx.click();
    const id = addBtn.dataset.add;
    app.roster[id] = (app.roster[id] | 0) + 1;
    renderBuilder();
  } else if (subBtn) {
    sfx.click();
    const id = subBtn.dataset.sub;
    app.roster[id] = Math.max(0, (app.roster[id] | 0) - 1);
    renderBuilder();
  } else if (infoBtn) {
    sfx.click();
    showUnitInfoCard(infoBtn.dataset.info, app.faction);
  }
});

$('btnBuilderBack').onclick = () => {
  sfx.click();
  stopOnlinePoll();
  app.mode = 'menu';
  showScreen('menu');
  checkLocalSave();
  refreshLobby();
};

$('btnClearArmy').onclick = () => {
  sfx.click();
  app.roster = emptyRoster();
  renderBuilder();
};

$('btnSaveArmy').onclick = () => {
  sfx.click();
  try {
    localStorage.setItem('tl_saved_army_' + app.faction, JSON.stringify(app.roster));
    toast('Army saved!');
  } catch {
    toast('Could not save army');
  }
};

$('btnLoadArmy').onclick = () => {
  sfx.click();
  try {
    const raw = localStorage.getItem('tl_saved_army_' + app.faction);
    if (!raw) { toast('No saved army for this side yet'); return; }
    app.roster = JSON.parse(raw);
    renderBuilder();
    toast('Saved army loaded!');
  } catch {
    toast('Could not load army');
  }
};

$('btnStartBattle').onclick = async () => {
  const v = validateRoster(app.roster);
  if (!v.ok) { toast(v.errors[0]); return; }
  sfx.click();

  if (app.mode === 'solo') {
    const enemyFaction = app.faction === 'legion' ? 'host' : 'legion';
    const aiRoster = buildAiRoster(Date.now());
    app.state = createBattleState({
      p1Faction: app.faction,
      p2Faction: enemyFaction,
      p1Roster: app.roster,
      p2Roster: aiRoster,
    });
    startBattleView();
    return;
  }

  // Online mode: submit hidden army, wait for opponent to be ready
  try {
    await FBNet.submitArmy(app.online.id, app.online.role, app.roster);
    app.onlineWaiting = true;
    openModal(`
      <strong style="font-size:17px">Army Ready!</strong>
      <p style="font-size:13px;color:var(--muted);margin:8px 0 12px">Waiting for your opponent to finish building their secret 1000-point army...</p>
      <button type="button" class="btn" style="width:100%" id="mWaitCancel">Leave Battle</button>
    `);
    $('mWaitCancel').onclick = () => {
      app.onlineWaiting = false;
      closeModal();
      stopOnlinePoll();
      showScreen('menu');
    };
    startOnlineBuildPoll();
  } catch (err) {
    toast('Failed to submit army: ' + (err.message || 'error'));
  }
};

function stopOnlinePoll() {
  if (app.online && app.online.pollTimer) {
    clearInterval(app.online.pollTimer);
    app.online.pollTimer = null;
  }
}

function startOnlineBuildPoll() {
  stopOnlinePoll();
  app.online.pollTimer = setInterval(async () => {
    try {
      const g = await FBNet.pollBuild(app.online.id, app.online.role);
      if (!g) return;
      if (app.online.role === 'host' && g.hostReady && g.guestReady && g.hostArmy && g.guestArmy) {
        stopOnlinePoll();
        const guestFaction = app.online.hostFaction === 'legion' ? 'host' : 'legion';
        app.state = createBattleState({
          p1Faction: app.online.hostFaction,
          p2Faction: guestFaction,
          p1Roster: g.hostArmy,
          p2Roster: g.guestArmy,
        });
        await FBNet.pushHostState(app.online.id, app.state, 'playing', 0, 'battle');
        app.online.lastAnimSeq = app.state.animSeq || 0;
        app.onlineWaiting = false;
        closeModal();
        startBattleView();
        startOnlineBattlePoll();
      } else if (app.online.role === 'guest' && g.meta?.phase === 'battle' && g.state) {
        stopOnlinePoll();
        app.state = g.state;
        app.online.lastAnimSeq = app.state.animSeq || 0;
        app.onlineWaiting = false;
        closeModal();
        startBattleView();
        startOnlineBattlePoll();
      }
    } catch {}
  }, 1400);
}

function startOnlineBattlePoll() {
  stopOnlinePoll();
  app.online.pollTimer = setInterval(async () => {
    if (!app.online || !app.state || app.busy) return;
    try {
      if (app.online.role === 'host') {
        const { orders } = await FBNet.hostPoll(app.online.id);
        if (orders && Array.isArray(orders.q)) {
          let changed = false;
          for (const ord of orders.q) {
            if (ord.seq <= app.online.ack) continue;
            app.online.ack = ord.seq;
            if (app.state.activeSide !== 'p2' || app.state.winner) continue;
            let ev = null;
            if (ord.type === 'move') ev = applyMove(app.state, ord.unitId, ord.x, ord.z);
            else if (ord.type === 'attack') ev = applyAttack(app.state, ord.shooterId, ord.targetId, !!ord.useSpecial);
            else if (ord.type === 'special') ev = applySelfOrAllySpecial(app.state, ord.unitId, ord.targetId || null);
            else if (ord.type === 'endTurn') ev = endTurn(app.state);
            if (ev) {
              changed = true;
              app.busy = true;
              app.world.syncState(app.state, app.mySide);
              await app.world.playEvent(ev, sfx);
              app.busy = false;
            }
          }
          if (changed) {
            await FBNet.pushHostState(app.online.id, app.state, app.state.winner ? 'done' : 'playing', app.online.ack, 'battle');
            refreshBattleHud();
            if (app.state.winner) showVictoryModal();
          }
        }
      } else {
        const { state } = await FBNet.guestPoll(app.online.id);
        if (state && (state.animSeq || 0) > (app.online.lastAnimSeq || 0)) {
          const ev = state.lastAnim;
          app.state = state;
          app.online.lastAnimSeq = state.animSeq || 0;
          app.world.syncState(app.state, app.mySide);
          if (ev) {
            app.busy = true;
            await app.world.playEvent(ev, sfx);
            app.busy = false;
          }
          refreshBattleHud();
          if (app.state.winner) showVictoryModal();
        }
      }
    } catch {}
  }, 1100);
}

async function sendOnlineOrder(ord) {
  app.online.seq += 1;
  ord.seq = app.online.seq;
  app.online.queue.push(ord);
  await FBNet.sendGuestOrder(app.online.id, app.online.seq, app.online.queue);
}

// ---------- BATTLE VIEW & INTERACTION ----------
function ensureWorld() {
  if (!app.world) {
    app.world = new BattleWorld($('battleCanvas'), {
      onTapTile: handleTapTile,
      onTapUnit: handleTapUnit,
    });
    window.View.onChange(() => app.world.resize());
  }
}

function startBattleView() {
  ensureWorld();
  showScreen('battle');
  app.selectedId = null;
  app.actionMode = 'move';
  app.pendingShot = null;
  app.world.syncState(app.state, app.mySide);
  selectNextReadyUnit();
  refreshBattleHud();
}

function isMyTurn() {
  return app.state && !app.state.winner && app.state.activeSide === app.mySide && !app.busy;
}

function selectUnit(id) {
  app.selectedId = id;
  app.actionMode = 'move';
  app.pendingShot = null;
  refreshBattleHud();
}

function selectNextReadyUnit() {
  if (!app.state) return;
  const mine = app.state.units.filter(u => u.alive && u.side === app.mySide && !u.acted);
  if (!mine.length) { app.selectedId = null; refreshBattleHud(); return; }
  const curIdx = mine.findIndex(u => u.id === app.selectedId);
  const next = mine[(curIdx + 1) % mine.length];
  selectUnit(next.id);
  app.world.focusTile(next.x, next.z);
}

function refreshBattleHud() {
  if (!app.state) return;
  app.world.syncState(app.state, app.mySide);

  const myAlive = app.state.units.filter(u => u.alive && u.side === app.mySide).length;
  const foeAlive = app.state.units.filter(u => u.alive && u.side !== app.mySide).length;
  const myTurn = app.state.activeSide === app.mySide;

  $('turnBadge').classList.toggle('enemy', !myTurn);
  $('turnLabel').textContent = `Turn ${app.state.turn} • ${myTurn ? 'Your Turn' : 'Enemy Turn'}`;
  $('scoreBlue').textContent = `You ${myAlive}`;
  $('scoreRed').textContent = `Foe ${foeAlive}`;

  const sel = app.selectedId ? unitById(app.state, app.selectedId) : null;
  const useSpecial = app.actionMode === 'special';

  let moves = [], targets = [], allies = [];
  if (sel && sel.alive && sel.side === app.mySide && isMyTurn()) {
    if (!sel.moved && app.actionMode === 'move') moves = getReachableTiles(app.state, sel);
    if (!sel.acted) {
      const def = CLASS_BY_ID[sel.cls];
      if (useSpecial && def.special.target === 'ally') {
        allies = getAttackableTargets(app.state, sel, true);
      } else if (!useSpecial || def.special.target === 'enemy') {
        targets = getAttackableTargets(app.state, sel, useSpecial);
      }
    }
  }

  const prevTarget = app.pendingShot ? unitById(app.state, app.pendingShot.targetId) : null;
  app.world.setHighlights({ selected: sel && sel.alive ? sel : null, moves, targets, allies, previewTarget: prevTarget });

  // Update preview bar
  if (app.pendingShot) {
    const p = app.pendingShot.preview;
    $('previewBar').classList.add('show');
    if (app.pendingShot.isHeal) {
      $('previewTitle').textContent = `Patch Up +${p.heal} HP`;
      $('previewDetail').textContent = 'Restores ally health';
      $('btnPreviewConfirm').textContent = 'Heal';
      $('btnPreviewConfirm').className = 'btn btn-green';
    } else {
      $('previewTitle').textContent = `${p.chance}% Hit • ${p.damage} Dmg${p.splashTargets?.length ? ` (+${p.splashTargets.length} splash)` : ''}`;
      $('previewDetail').textContent = p.reasons.join(' • ');
      $('btnPreviewConfirm').textContent = p.specialName ? p.specialName : 'Fire';
      $('btnPreviewConfirm').className = 'btn btn-red';
    }
  } else {
    $('previewBar').classList.remove('show');
  }

  // Update bottom unit tray
  if (sel && sel.alive) {
    const def = CLASS_BY_ID[sel.cls];
    const isMine = sel.side === app.mySide;
    $('selIcon').innerHTML = unitIconSvg(sel.cls, isMine ? '#3b82f6' : '#ef4444');
    $('selName').textContent = `${def.names[sel.faction]} (${sel.hp}/${sel.maxHp})`;
    const status = !isMine
      ? 'Enemy unit — tap ? Info for stats'
      : (sel.acted ? 'Done this turn' : (sel.moved ? 'Moved • Ready to act' : 'Ready to move & act'));
    $('selSub').textContent = status + (sel.suppressed ? ' • Slowed' : '');
    const pct = Math.max(0, Math.round((sel.hp / sel.maxHp) * 100));
    $('selHpFill').style.width = pct + '%';
    $('selHpFill').style.background = pct > 55 ? 'var(--green)' : (pct > 28 ? 'var(--gold)' : 'var(--red)');

    $('btnActAttack').disabled = !(isMine && isMyTurn() && !sel.acted && getAttackableTargets(app.state, sel, false).length > 0);
    const spReady = isMine && isMyTurn() && !sel.acted && sel.cd === 0;
    $('btnActSpecial').disabled = !spReady;
    $('btnActSpecial').textContent = sel.cd > 0 ? `${def.special.name} (${sel.cd})` : def.special.name;
  } else {
    $('selIcon').innerHTML = '';
    $('selName').textContent = 'Tap a unit';
    $('selSub').textContent = 'Blue ring = your unit • Gold = Commander';
    $('selHpFill').style.width = '0%';
    $('btnActAttack').disabled = true;
    $('btnActSpecial').disabled = true;
    $('btnActSpecial').textContent = 'Special';
  }

  $('btnEndTurn').disabled = !isMyTurn();
  $('btnActNext').disabled = !isMyTurn();
}

async function handleTapUnit(unitId) {
  if (!app.state || app.busy) return;
  const u = unitById(app.state, unitId);
  if (!u || !u.alive) return;
  sfx.click();

  const sel = app.selectedId ? unitById(app.state, app.selectedId) : null;

  // If currently targeting ally heal
  if (sel && sel.side === app.mySide && app.actionMode === 'special' && CLASS_BY_ID[sel.cls].special.target === 'ally' && u.side === app.mySide && isMyTurn()) {
    const allies = getAttackableTargets(app.state, sel, true);
    const match = allies.find(a => a.unit.id === u.id);
    if (match) {
      if (app.pendingShot && app.pendingShot.targetId === u.id) {
        await confirmPendingShot();
      } else {
        app.pendingShot = { shooterId: sel.id, targetId: u.id, useSpecial: true, preview: match.preview, isHeal: true };
        refreshBattleHud();
      }
      return;
    }
  }

  // If tapping own unit, select it
  if (u.side === app.mySide) {
    selectUnit(u.id);
    return;
  }

  // Tapping an enemy while one of our ready units is selected -> show hit chance preview (second tap fires!)
  if (sel && sel.alive && sel.side === app.mySide && !sel.acted && isMyTurn()) {
    const useSp = app.actionMode === 'special' && CLASS_BY_ID[sel.cls].special.target === 'enemy' && sel.cd === 0;
    const prev = calcShotPreview(app.state, sel, u, useSp);
    if (prev.canHit) {
      if (app.pendingShot && app.pendingShot.targetId === u.id && app.pendingShot.useSpecial === useSp) {
        await confirmPendingShot();
      } else {
        app.pendingShot = { shooterId: sel.id, targetId: u.id, useSpecial: useSp, preview: prev, isHeal: false };
        refreshBattleHud();
      }
      return;
    } else {
      toast(prev.reason || 'Cannot target');
    }
  }

  // Otherwise inspect enemy unit
  selectUnit(u.id);
}

async function handleTapTile(x, z) {
  if (!app.state || app.busy) return;
  const occ = unitAt(app.state, x, z);
  if (occ) { handleTapUnit(occ.id); return; }

  const sel = app.selectedId ? unitById(app.state, app.selectedId) : null;
  if (sel && sel.alive && sel.side === app.mySide && !sel.moved && isMyTurn() && app.actionMode === 'move') {
    const reach = getReachableTiles(app.state, sel);
    if (reach.some(t => t.x === x && t.z === z)) {
      sfx.click();
      app.pendingShot = null;
      await performMove(sel.id, x, z);
      return;
    }
  }

  // Tapping any non-move tile opens its tap-to-learn terrain card
  sfx.click();
  showTerrainInfoCard(app.state.grid[z][x]);
}

async function performMove(unitId, x, z) {
  if (app.mode === 'online' && app.online.role === 'guest') {
    await sendOnlineOrder({ type: 'move', unitId, x, z });
    toast('Moving...');
    return;
  }
  const ev = applyMove(app.state, unitId, x, z);
  if (!ev) return;
  app.busy = true;
  await app.world.playEvent(ev, sfx);
  app.busy = false;
  if (app.mode === 'online') await FBNet.pushHostState(app.online.id, app.state, 'playing', app.online.ack, 'battle');
  else saveSoloLocal();
  refreshBattleHud();
}

async function confirmPendingShot() {
  if (!app.pendingShot || !isMyTurn()) return;
  const { shooterId, targetId, useSpecial, isHeal } = app.pendingShot;
  app.pendingShot = null;
  app.actionMode = 'move';

  if (app.mode === 'online' && app.online.role === 'guest') {
    await sendOnlineOrder(isHeal
      ? { type: 'special', unitId: shooterId, targetId }
      : { type: 'attack', shooterId, targetId, useSpecial });
    refreshBattleHud();
    return;
  }

  const ev = isHeal
    ? applySelfOrAllySpecial(app.state, shooterId, targetId)
    : applyAttack(app.state, shooterId, targetId, useSpecial);
  if (!ev) { refreshBattleHud(); return; }

  app.busy = true;
  await app.world.playEvent(ev, sfx);
  app.busy = false;

  if (ev.type === 'attack') {
    toast(ev.hit ? `Hit for ${ev.hits[0].damage} dmg!` : 'Missed!');
  } else if (ev.type === 'heal') {
    toast('Unit patched up!');
  }

  if (app.mode === 'online') {
    await FBNet.pushHostState(app.online.id, app.state, app.state.winner ? 'done' : 'playing', app.online.ack, 'battle');
  } else {
    saveSoloLocal();
  }
  refreshBattleHud();
  if (app.state.winner) { showVictoryModal(); return; }
  // Auto-select next ready unit if any
  const stillReady = app.state.units.some(u => u.alive && u.side === app.mySide && !u.acted);
  if (stillReady) selectNextReadyUnit();
}

async function performEndTurn() {
  if (!isMyTurn()) return;
  sfx.turn();
  app.pendingShot = null;
  app.actionMode = 'move';

  if (app.mode === 'online' && app.online.role === 'guest') {
    await sendOnlineOrder({ type: 'endTurn' });
    toast('Ending turn...');
    return;
  }

  endTurn(app.state);
  if (app.mode === 'online') {
    await FBNet.pushHostState(app.online.id, app.state, 'playing', app.online.ack, 'battle');
    refreshBattleHud();
    return;
  }

  saveSoloLocal();
  refreshBattleHud();
  // Run AI turn
  await runAiTurn();
}

async function runAiTurn() {
  if (!app.state || app.state.winner || app.state.activeSide !== 'p2') return;
  app.busy = true;
  refreshBattleHud();
  let guard = 0;
  while (app.state.activeSide === 'p2' && !app.state.winner && guard++ < 40) {
    const res = stepAiUnit(app.state, 'p2');
    for (const ev of res.events) {
      app.world.syncState(app.state, app.mySide);
      await app.world.playEvent(ev, sfx);
    }
    if (res.done) break;
  }
  app.busy = false;
  saveSoloLocal();
  refreshBattleHud();
  if (app.state.winner) { showVictoryModal(); return; }
  sfx.turn();
  toast('Your Turn!');
  selectNextReadyUnit();
}

function saveSoloLocal() {
  if (app.mode !== 'solo' || !app.state) return;
  try {
    if (app.state.winner) localStorage.removeItem('tl_solo_save');
    else localStorage.setItem('tl_solo_save', JSON.stringify(app.state));
  } catch {}
}

function showVictoryModal() {
  const won = app.state.winner === app.mySide;
  won ? sfx.victory() : sfx.defeat();
  openModal(`
    <h2 style="margin:0 0 6px;color:${won ? 'var(--gold)' : 'var(--red)'}">${won ? 'Victory!' : 'Defeat'}</h2>
    <p style="margin:0 0 12px;font-size:14px">${app.state.winReason}</p>
    <p style="margin:0 0 14px;font-size:12px;color:var(--muted)">Completed on Turn ${app.state.turn}.</p>
    <div class="row">
      <button type="button" class="btn grow" id="mWinMenu">Main Menu</button>
      <button type="button" class="btn btn-gold grow" id="mWinAgain">Play Again</button>
    </div>
  `);
  $('mWinMenu').onclick = () => {
    closeModal();
    stopOnlinePoll();
    app.mode = 'menu';
    showScreen('menu');
    checkLocalSave();
    refreshLobby();
  };
  $('mWinAgain').onclick = () => {
    closeModal();
    if (app.mode === 'solo') openBuilder();
    else { stopOnlinePoll(); app.mode = 'menu'; showScreen('menu'); refreshLobby(); }
  };
}

// ---------- HUD BUTTONS ----------
$('btnPreviewConfirm').onclick = confirmPendingShot;
$('btnPreviewCancel').onclick = () => { sfx.click(); app.pendingShot = null; refreshBattleHud(); };

$('btnActAttack').onclick = () => {
  sfx.click();
  app.actionMode = 'attack';
  app.pendingShot = null;
  const sel = app.selectedId ? unitById(app.state, app.selectedId) : null;
  const targets = sel ? getAttackableTargets(app.state, sel, false) : [];
  if (targets.length >= 1) {
    targets.sort((a, b) => b.preview.chance - a.preview.chance);
    app.pendingShot = { shooterId: sel.id, targetId: targets[0].unit.id, useSpecial: false, preview: targets[0].preview, isHeal: false };
    if (targets.length > 1) toast('Showing best shot — tap any red enemy to switch');
  }
  refreshBattleHud();
};

$('btnActSpecial').onclick = async () => {
  sfx.click();
  const sel = app.selectedId ? unitById(app.state, app.selectedId) : null;
  if (!sel || !isMyTurn() || sel.acted || sel.cd > 0) return;
  const def = CLASS_BY_ID[sel.cls];
  if (def.special.target === 'self') {
    if (app.mode === 'online' && app.online.role === 'guest') {
      await sendOnlineOrder({ type: 'special', unitId: sel.id });
      toast(def.special.name + '!');
      return;
    }
    const ev = applySelfOrAllySpecial(app.state, sel.id);
    if (ev) {
      app.busy = true;
      await app.world.playEvent(ev, sfx);
      app.busy = false;
      toast(def.special.name + '!');
      if (app.mode === 'online') await FBNet.pushHostState(app.online.id, app.state, 'playing', app.online.ack, 'battle');
      else saveSoloLocal();
      refreshBattleHud();
    }
    return;
  }
  app.actionMode = 'special';
  app.pendingShot = null;
  const list = getAttackableTargets(app.state, sel, true);
  if (!list.length) {
    toast(def.special.target === 'ally' ? 'No wounded allies within 3 tiles' : 'No enemy in range');
    app.actionMode = 'move';
  } else if (list.length === 1) {
    app.pendingShot = {
      shooterId: sel.id,
      targetId: list[0].unit.id,
      useSpecial: true,
      preview: list[0].preview,
      isHeal: def.special.target === 'ally',
    };
  } else {
    toast(def.special.target === 'ally' ? 'Tap a green-ringed ally to heal' : 'Tap a red-ringed enemy');
  }
  refreshBattleHud();
};

$('btnActInfo').onclick = () => {
  sfx.click();
  const sel = app.selectedId ? unitById(app.state, app.selectedId) : null;
  if (sel) showUnitInfoCard(sel.cls, sel.faction, sel);
  else showHelpCard();
};

$('btnActNext').onclick = () => { sfx.click(); selectNextReadyUnit(); };
$('btnEndTurn').onclick = performEndTurn;

$('btnHudInfo').onclick = () => { sfx.click(); showHelpCard(); };
$('btnHudSound').onclick = () => {
  sfx.muted = !sfx.muted;
  $('btnHudSound').textContent = sfx.muted ? 'Sound Off' : 'Sound On';
};
$('btnHudMotion').onclick = () => {
  ensureWorld();
  app.world.reducedMotion = !app.world.reducedMotion;
  $('btnHudMotion').textContent = app.world.reducedMotion ? 'Motion Off' : 'Motion On';
};
$('btnHudSave').onclick = async () => {
  sfx.click();
  if (app.mode === 'online' && app.online) {
    try {
      await FBNet.saveGame(app.online.id, app.state, app.online.ack);
      toast('Online battle saved!');
    } catch { toast('Could not save online'); }
  } else {
    saveSoloLocal();
    toast('Battle saved!');
  }
};
$('btnHudMenu').onclick = () => {
  sfx.click();
  stopOnlinePoll();
  if (app.mode === 'solo') saveSoloLocal();
  app.mode = 'menu';
  showScreen('menu');
  checkLocalSave();
  refreshLobby();
};

$('btnCamIn').onclick = () => { sfx.click(); app.world && app.world.zoomBy(-2.5); };
$('btnCamOut').onclick = () => { sfx.click(); app.world && app.world.zoomBy(2.5); };
$('btnCamRot').onclick = () => { sfx.click(); app.world && app.world.rotateBy(Math.PI / 4); };
$('btnCamCtr').onclick = () => { sfx.click(); app.world && app.world.centerCamera(); };

// Expose read-only hook for automated tests
window.__TL__ = {
  getState: () => app.state,
  getMode: () => app.mode,
  getRoster: () => app.roster,
  selectUnit,
  performMove,
  confirmPendingShot,
  performEndTurn,
};

// Boot
checkLocalSave();
refreshLobby();
