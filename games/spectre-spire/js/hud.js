// In-game HUD, kept minimal: a small level chip, hearts, the bag, a pad readout only while a pad is on, and the map.
import * as THREE from 'three';
import { HUNTERS, GHOSTS } from './config.js?v=10';
import { GHOST_KINDS, LOOT_KINDS, HI } from './sim.js?v=10';
import { icon, ABILITY_ICON } from './icons.js?v=10';
import { $ } from './ui.js?v=10';
import { lineClear } from './tower.js?v=10';

const cache = new Map();
const set = (el, key, val, prop = 'textContent') => { const k = key + prop; if (cache.get(k) !== val) { cache.set(k, val); el[prop] = val; } };
const heartsHTML = (hp, max = 3) => Array.from({ length: max }, (_, i) => icon('heart', i < hp ? '' : 'empty')).join('');

export function resetHud() { cache.clear(); $('#labels').innerHTML = ''; labelEls.clear(); }

export function updateTopBar(snap, floor, me) {
  set($('#hFloor'), 'fl', `Level ${snap.n}/${snap.tot}`);
  set($('#hType'), 'ty', floor.themeName || '');
  const pd = snap.pd || [];
  const done = pd.filter((q) => q[1] === 3).length;
  set($('#hPads'), 'pads', snap.lv ? 'Back to the van!' : `Pads ${done}/${pd.length}`);
  $('.floorchip').classList.toggle('leave', !!snap.lv);
  set($('#hBag'), 'bag', `$${snap.bg || 0}`);
  // the pad readout appears only while a pad is switched on
  const act = pd.find((q) => q[1] === 1 || q[1] === 2);
  const qp = $('.quota');
  qp.hidden = !act;
  if (act) {
    const need = (floor.pads.find((p) => p.id === act[0]) || {}).need || 1, got = Math.round(act[2]);
    set($('#hQuota'), 'q', act[1] === 2 ? 'Extracting…' : `$${got} / $${need}`);
    $('#hQbar').style.width = Math.min(100, (got / need) * 100) + '%';
    qp.classList.toggle('met', act[1] === 2);
  }
  set($('#hBank'), 'bank', `$${snap.gold}`);
  // team chips
  const chips = Object.entries(snap.h).map(([pid, h]) => {
    const [name, hi, bot, hp, down] = h, c = HUNTERS[hi].css;
    return `<div class="tchip ${pid === me ? 'me' : ''} ${down ? 'down' : ''}" style="--c:${c}"><span class="dot"></span>${esc(name)}${bot ? ' (cpu)' : ''} <span class="hp">${down ? 'spooked' : '♥'.repeat(hp)}</span></div>`;
  }).join('');
  set($('#team'), 'team', chips, 'innerHTML');
  const mine = snap.h[me];
  if (mine) {
    const [, hi, , hp, down, cd, turbo] = mine;
    set($('#hearts'), 'hearts', heartsHTML(hp), 'innerHTML');
    $('#downNote').hidden = !down;
    const H = HUNTERS[hi];
    const sk = $('#bSkill');
    sk.style.setProperty('--hc', H.css);
    set($('#skillText'), 'sk', cd > 0 ? Math.ceil(cd) + 's' : H.abilityName);
    if (cache.get('skico') !== H.ability) { cache.set('skico', H.ability); sk.querySelector('.ic').outerHTML = icon(ABILITY_ICON[H.ability]); sk.dataset.tip = H.long; sk.title = H.long; }
    sk.classList.toggle('cool', cd > 0);
    sk.querySelector('.cdring circle').style.strokeDashoffset = String(113 * Math.min(1, cd / H.cd));
    sk.classList.toggle('active', !!turbo);
  }
  // guide button
  const pdOn = pd.some((q) => q[1] === 1 || q[1] === 2);
  set($('#guideText'), 'gt', snap.lv ? (snap.dep > 0 ? 'Driving off…' : 'To the van') : pdOn ? 'To the pad' : 'To a pad');
  $('#guideBtn').classList.toggle('ready', !!snap.lv);
}

export function updateAim(target) {
  const cross = $('#cross'), lab = $('#aimLabel');
  cross.className = target ? target.type : '';
  if (!target) { lab.classList.remove('on'); return; }
  lab.classList.add('on');
  set(lab, 'aim', target.html, 'innerHTML');
}

export function aimText(target) {
  const d = GHOSTS[target.kind];
  if (target.stunned) return `${d.name} · <b>hold Suck</b>${d.need > 1 ? ' · 2 hunters' : ''}`;
  return `${d.name}${d.need > 1 ? ' · 2 hunters' : ''}`;
}

// labels that float over creatures, hunters, dens and jars
const labelEls = new Map();
const v3 = new THREE.Vector3();
export function updateLabels(view, snap, me, floor, w, h) {
  const want = new Map();
  const add = (key, x, y, z, html, cls = '') => want.set(key, { x, y, z, html, cls });
  for (const g of snap.g) {
    const [id, ki, x, y, z, , st, cap, hp] = g, kind = GHOST_KINDS[ki], size = GHOSTS[kind].size;
    if (kind === 'boss') add('g' + id, x, y + size, z, `Night Manager · ${hp} left<div class="bar"><i style="width:${cap}%"></i></div>`);
    else if (st & 16) add('g' + id, x, y + size * 0.8, z, `Need 2 hunters!<div class="bar"><i style="width:${cap}%"></i></div>`, 'need');
    else if (st & 2) add('g' + id, x, y + size * 0.8, z, `<div class="bar"><i style="width:${cap}%"></i></div>`);
  }
  for (const [pid, hh] of Object.entries(snap.h)) {
    if (pid === me) continue;
    const name = hh[HI.name], hi = hh[HI.h], down = hh[HI.down], revive = hh[HI.revive];
    const x = hh[HI.x], y = hh[HI.y], z = hh[HI.z], hp = hh[HI.hp];
    const c = HUNTERS[hi].css;
    if (down) {
      const hd = snap.l.find((l) => LOOT_KINDS[l[8]] === 'head' && l[11] === pid);
      if (hd) add('h' + pid, hd[1], hd[2] + 0.5, hd[3], `<span class="tagc" style="--c:${c}">${esc(name)}</span> · stand here<div class="bar"><i style="width:${Math.round(revive / 2.5 * 100)}%"></i></div>`, 'need');
    } else add('h' + pid, x, y + 2.05, z, `<span class="tagc" style="--c:${c}">${esc(name)}</span> <span class="hp">${'♥'.repeat(Math.max(0, hp))}</span>`);
  }
  const layer = $('#labels');
  for (const [k, el] of labelEls) if (!want.has(k)) { el.remove(); labelEls.delete(k); }
  for (const [k, d] of want) {
    let el = labelEls.get(k);
    if (!el) { el = document.createElement('div'); el.className = 'wl'; layer.appendChild(el); labelEls.set(k, el); }
    v3.set(d.x, d.y, d.z).project(view.camera);
    const dist = view.camera.position.distanceTo(v3.set(d.x, d.y, d.z));
    const behind = v3.set(d.x, d.y, d.z).project(view.camera).z > 1;
    const far = dist > (d.cls === 'need' ? 18 : 14);
    if (behind || far || (floor && !lineClear(floor, view.camera.position.x, view.camera.position.z, d.x, d.z, 1.5))) { el.style.display = 'none'; continue; }
    el.style.display = '';
    if (el._html !== d.html) { el.innerHTML = d.html; el._html = d.html; }
    el.className = 'wl ' + d.cls;
    // labels never sit on the top bar (quota, timer): ones that would are pushed just below it
    const ly = Math.max(topBarBottom() + 30, (-v3.y * 0.5 + 0.5) * h);
    el.style.transform = `translate(-50%,-100%) translate(${(v3.x * 0.5 + 0.5) * w}px, ${ly}px)`;
  }
}
let barY = 0, barAt = 0;
function topBarBottom() {
  const now = performance.now();
  if (now - barAt > 500) { barAt = now; barY = 0; for (const sel of ['.topbar', '#team']) { const r = document.querySelector(sel)?.getBoundingClientRect(); if (r && r.height) barY = Math.max(barY, r.bottom); } }
  return barY;
}

export function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------- the map: rooms you (or friends) have seen, the van, pads, friends and fallen heads
export function drawMap(canvas, floor, explored, snap, me, player) {
  const W = canvas.clientWidth || 320, H = canvas.clientHeight || 320, dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(W * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  const g = canvas.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const worldD = floor.worldD + floor.cab.d, pad = 14;
  const k = Math.min((W - pad * 2) / floor.worldW, (H - pad * 2) / worldD);
  const ox = (W - floor.worldW * k) / 2, oz = (H - worldD * k) / 2;
  const X = (x) => ox + x * k, Z = (z) => oz + z * k;
  const S = floor.S;
  // rooms and doors
  for (const r of floor.rooms) {
    const seen = explored.has(r.id);
    g.fillStyle = seen ? 'rgba(200,184,150,0.28)' : 'rgba(200,184,150,0.05)';
    g.strokeStyle = seen ? 'rgba(230,214,170,0.75)' : 'rgba(230,214,170,0.15)';
    g.lineWidth = 1.5;
    g.fillRect(X(r.x0) + 1, Z(r.z0) + 1, S * k - 2, S * k - 2);
    g.strokeRect(X(r.x0) + 1, Z(r.z0) + 1, S * k - 2, S * k - 2);
  }
  // van bay
  const cab = floor.cab;
  g.fillStyle = 'rgba(175,54,35,0.6)'; g.fillRect(X(cab.x - cab.w / 2), Z(cab.z0), cab.w * k, cab.d * k);
  g.fillStyle = '#f2e6c8'; g.font = 'bold 11px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('VAN', X(cab.x), Z(cab.z0 + cab.d / 2));
  // pads (shown once their room is seen)
  const st = new Map((snap.pd || []).map((q) => [q[0], q[1]]));
  for (const p of floor.pads) {
    const room = floor.rooms.find((r) => r.id === p.room);
    if (room && !explored.has(room.id)) continue;
    const s = st.get(p.id) || 0;
    g.fillStyle = ['#7aa898', '#58ffb0', '#ffd060', '#3a5a50'][s];
    g.beginPath(); g.arc(X(p.x), Z(p.z), Math.max(5, k * 0.9), 0, Math.PI * 2); g.fill();
    g.fillStyle = '#0a0f0c'; g.fillText(s === 3 ? '✓' : String(p.id + 1), X(p.x), Z(p.z) + 0.5);
  }
  // heads
  for (const l of snap.l) if (LOOT_KINDS[l[8]] === 'head') { g.strokeStyle = '#ff6a5a'; g.lineWidth = 2; g.beginPath(); g.arc(X(l[1]), Z(l[3]), 6, 0, Math.PI * 2); g.stroke(); }
  // friends
  for (const [pid, h] of Object.entries(snap.h)) {
    if (pid === me || h[HI.down]) continue;
    g.fillStyle = HUNTERS[h[HI.h]].css; g.beginPath(); g.arc(X(h[HI.x]), Z(h[HI.z]), 4, 0, Math.PI * 2); g.fill();
  }
  // me, with a facing arrow
  const mx = X(player.x), mz = Z(player.z), a = player.yaw;
  g.save(); g.translate(mx, mz); g.rotate(-a);
  g.fillStyle = '#fff4d0'; g.beginPath(); g.moveTo(0, -8); g.lineTo(5, 5); g.lineTo(0, 2); g.lineTo(-5, 5); g.closePath(); g.fill();
  g.restore();
}
