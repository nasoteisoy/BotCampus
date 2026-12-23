/* 2027 Big Calendar - shared wall planner for two people. Local-first, share by link. */
(function () {
'use strict';

const COLORS = [
  { id: 'yellow', hex: '#f7e14b', name: 'Plans' },
  { id: 'orange', hex: '#f5a13a', name: 'Trips' },
  { id: 'green',  hex: '#8fd14f', name: 'Family' },
  { id: 'pink',   hex: '#f58fc0', name: 'Date Night' },
  { id: 'blue',   hex: '#6db3f2', name: 'Work' },
  { id: 'purple', hex: '#b48cf0', name: 'Birthdays' },
  { id: 'red',    hex: '#f26b6b', name: 'Important' },
  { id: 'teal',   hex: '#5fd3c8', name: 'Health' },
];
const COLOR = Object.fromEntries(COLORS.map(c => [c.id, c]));
const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const MONTH_LONG = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const WD = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']; // Monday-first so weekends sit together
const KEY = 'bigCalendar.v1';
const UKEY = 'bigCalendar.ui.v1';
const COLS = 37;
const GEO = { lw: 64, cw: 60, rh: 84, hh: 30 };

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const pad = n => String(n).padStart(2, '0');
const iso = (y, m, d) => y + '-' + pad(m + 1) + '-' + pad(d);
const parseISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const toISO = dt => iso(dt.getFullYear(), dt.getMonth(), dt.getDate());
const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return toISO(d); };
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const wdMon = dt => (dt.getDay() + 6) % 7; // Mon=0 .. Sun=6
const todayISO = () => toISO(new Date());
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------------- state ---------------- */
let data = load();
let ui = loadUI();
const state = {
  year: ui.year || 2027,
  view: ui.view || 'year',
  cursor: ui.cursor || (ui.year === 2026 || !ui.year ? (todayISO().slice(0, 4) === String(ui.year || 2027) ? todayISO() : (ui.year || 2027) + '-01-01') : (ui.year || 2027) + '-01-01'),
  rot: ui.rot ? -90 : 0, // 0 or -90 (counter-clockwise keeps JAN at the top)
  scale: 1, tx: 0, ty: 0, fitted: true,
  hidden: new Set(ui.hidden || []),
};

function defaults() {
  const legend = {}; COLORS.forEach(c => legend[c.id] = c.name);
  return { v: 1, events: [], legend, updatedAt: 0 };
}
function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) return normalize(JSON.parse(raw)); } catch (e) {}
  return defaults();
}
function normalize(d) {
  const out = defaults();
  if (!d || typeof d !== 'object') return out;
  if (d.legend && typeof d.legend === 'object') COLORS.forEach(c => { if (typeof d.legend[c.id] === 'string') out.legend[c.id] = d.legend[c.id].slice(0, 24); });
  if (Array.isArray(d.events)) d.events.forEach(e => { const n = normEvent(e); if (n) out.events.push(n); });
  out.updatedAt = Number(d.updatedAt) || 0;
  return out;
}
function normEvent(e) {
  if (!e || typeof e !== 'object') return null;
  const ok = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  if (!ok(e.start)) return null;
  let end = ok(e.end) ? e.end : e.start;
  if (end < e.start) end = e.start;
  return {
    id: typeof e.id === 'string' && e.id ? e.id.slice(0, 40) : uid(),
    title: String(e.title || 'Note').slice(0, 60),
    start: e.start, end,
    color: COLOR[e.color] ? e.color : 'yellow',
    notes: String(e.notes || '').slice(0, 500),
    category: String(e.category || '').slice(0, 24),
    demo: !!e.demo,
    updatedAt: Number(e.updatedAt) || 0,
  };
}
function save() { data.updatedAt = Date.now(); try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { toast('Could not save on this phone'); } }
function loadUI() { try { return JSON.parse(localStorage.getItem(UKEY)) || {}; } catch (e) { return {}; } }
function saveUI() { try { localStorage.setItem(UKEY, JSON.stringify({ year: state.year, view: state.view, cursor: state.cursor, rot: state.rot, hidden: Array.from(state.hidden) })); } catch (e) {} }

const visible = e => !state.hidden.has(e.color);
function eventsOn(day) { return data.events.filter(e => visible(e) && e.start <= day && e.end >= day).sort((a, b) => a.start.localeCompare(b.start) || (b.end.localeCompare(a.end))); }
function fmtDay(s, opts) { return parseISO(s).toLocaleDateString('en-US', opts || { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }); }
function fmtRange(e) {
  if (e.start === e.end) return fmtDay(e.start, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  return fmtDay(e.start, { month: 'short', day: 'numeric' }) + ' – ' + fmtDay(e.end, { month: 'short', day: 'numeric', year: 'numeric' });
}

/* ---------------- toast ---------------- */
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2400); }

/* ---------------- header ---------------- */
function fillYears() {
  const sel = $('#yearSel'); sel.innerHTML = '';
  const ys = new Set([2025, 2026, 2027, 2028, 2029, 2030, state.year]);
  data.events.forEach(e => { ys.add(+e.start.slice(0, 4)); ys.add(+e.end.slice(0, 4)); });
  Array.from(ys).sort().forEach(y => { const o = document.createElement('option'); o.value = y; o.textContent = y; sel.appendChild(o); });
  sel.value = state.year;
}
function setYear(y) {
  y = clamp(y, 1970, 2100);
  const shift = y - state.year;
  state.year = y;
  if (shift) { const c = parseISO(state.cursor); c.setFullYear(c.getFullYear() + shift); state.cursor = toISO(c); }
  saveUI(); renderAll();
}

function renderLegend() {
  const el = $('#legend'); el.innerHTML = '';
  COLORS.forEach(c => {
    const b = document.createElement('button');
    b.className = 'chip' + (state.hidden.has(c.id) ? ' off' : '');
    b.dataset.color = c.id;
    b.innerHTML = '<span class="dot" style="background:' + c.hex + '"></span><span>' + esc(data.legend[c.id] || c.name) + '</span>';
    b.title = 'Tap to show or hide ' + (data.legend[c.id] || c.name);
    b.addEventListener('click', () => { if (state.hidden.has(c.id)) state.hidden.delete(c.id); else state.hidden.add(c.id); saveUI(); renderLegend(); renderView(); });
    el.appendChild(b);
  });
  const ed = document.createElement('button');
  ed.className = 'chip edit'; ed.id = 'legendEditBtn';
  ed.innerHTML = '<span>Edit Names</span>';
  ed.addEventListener('click', openLegendEdit);
  el.appendChild(ed);
  const anyHidden = state.hidden.size > 0;
  if (anyHidden) {
    const all = document.createElement('button'); all.className = 'chip edit'; all.id = 'legendAllBtn';
    all.innerHTML = '<span>Show All</span>';
    all.addEventListener('click', () => { state.hidden.clear(); saveUI(); renderLegend(); renderView(); });
    el.appendChild(all);
  }
}

/* ---------------- year board ---------------- */
const board = $('#yearBoard');
function boardSize() { return { w: GEO.lw + COLS * GEO.cw + 4, h: GEO.hh + 12 * GEO.rh + 4 }; }
// Make rows taller (never shorter) when the fitted board would leave empty space along its height.
function tuneRows() {
  GEO.rh = 84;
  document.documentElement.style.setProperty('--rh', '84px');
  const s = stageSize(), b = boardSize(), pad = 8;
  const aw = s.w - pad * 2, ah = s.h - pad * 2;
  if (aw <= 0 || ah <= 0) return;
  // fit is limited by width when aw/b.w < ah/b.h (unrotated) ; rotated: limited by height when ah/b.w < aw/b.h
  let k = state.rot ? Math.min(aw / b.h, ah / b.w) : Math.min(aw / b.w, ah / b.h);
  const spanAlongHeight = state.rot ? aw : ah; // screen px available along the board's vertical axis
  const wantH = spanAlongHeight / k; // board height that would fill it
  const rh = Math.floor((wantH - GEO.hh - 4) / 12);
  if (rh > 84) { GEO.rh = Math.min(rh, 150); document.documentElement.style.setProperty('--rh', GEO.rh + 'px'); }
}

function renderYear() {
  const y = state.year, t = todayISO();
  $('#titleYear').textContent = y;
  let html = '<div class="yb-head"><div class="yb-corner"></div>';
  for (let c = 0; c < COLS; c++) { const w = c % 7; html += '<div class="hc' + (w >= 5 ? ' we' : '') + '">' + WD[w].toUpperCase() + '</div>'; }
  html += '</div>';
  for (let m = 0; m < 12; m++) {
    const off = wdMon(new Date(y, m, 1));
    const dim = daysIn(y, m);
    html += '<div class="yb-row" data-month="' + m + '"><div class="yb-mlab" data-month="' + m + '" title="Open ' + MONTH_LONG[m] + '">' + MONTHS[m] + '</div>';
    for (let c = 0; c < COLS; c++) {
      const d = c - off + 1;
      const w = c % 7;
      if (d < 1 || d > dim) { html += '<div class="cell empty' + (w >= 5 ? ' we' : '') + '"></div>'; continue; }
      const day = iso(y, m, d);
      html += '<div class="cell' + (w >= 5 ? ' we' : '') + (day === t ? ' today' : '') + '" data-day="' + day + '"><span class="dn">' + d + '</span><span class="dw">' + WD[w] + '</span></div>';
    }
    html += '</div>';
    // event bars for this month
  }
  board.innerHTML = html;
  board.style.width = boardSize().w + 'px';
  board.style.height = boardSize().h + 'px';
  layoutBars();
}

function layoutBars() {
  const y = state.year;
  const LANE_TOP = 20, LANE_H = GEO.rh >= 110 ? 24 : 18, MAX_LANES = 3;
  const rows = $$('.yb-row', board);
  for (let m = 0; m < 12; m++) {
    const row = rows[m];
    const off = wdMon(new Date(y, m, 1));
    const dim = daysIn(y, m);
    const mStart = iso(y, m, 1), mEnd = iso(y, m, dim);
    const evs = data.events.filter(e => visible(e) && e.start <= mEnd && e.end >= mStart)
      .sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end));
    const lanes = []; // lanes[i] = array of [c0,c1]
    const placed = [];
    evs.forEach(e => {
      const sd = e.start < mStart ? 1 : +e.start.slice(8, 10);
      const ed = e.end > mEnd ? dim : +e.end.slice(8, 10);
      const c0 = off + sd - 1, c1 = off + ed - 1;
      let li = lanes.findIndex(l => l.every(([a, b]) => c1 < a || c0 > b));
      if (li < 0) { li = lanes.length; lanes.push([]); }
      lanes[li].push([c0, c1]);
      placed.push({ e, c0, c1, li, sd, ed });
    });
    const overflow = lanes.length > MAX_LANES;
    const shown = overflow ? MAX_LANES - 1 : MAX_LANES;
    const hiddenByDay = {};
    placed.forEach(p => {
      if (p.li < shown) {
        const b = document.createElement('div');
        b.className = 'bar';
        b.dataset.id = p.e.id;
        b.style.left = (GEO.lw + p.c0 * GEO.cw + 2) + 'px';
        b.style.width = ((p.c1 - p.c0 + 1) * GEO.cw - 4) + 'px';
        b.style.top = (LANE_TOP + p.li * LANE_H) + 'px';
        b.style.height = (LANE_H - 3) + 'px';
        b.style.lineHeight = (LANE_H - 5) + 'px';
        b.style.background = COLOR[p.e.color].hex;
        b.textContent = p.e.title;
        b.title = p.e.title;
        row.appendChild(b);
      } else {
        for (let d = p.sd; d <= p.ed; d++) hiddenByDay[d] = (hiddenByDay[d] || 0) + 1;
      }
    });
    Object.keys(hiddenByDay).forEach(d => {
      const c = off + (+d) - 1;
      const b = document.createElement('div');
      b.className = 'bar more';
      b.dataset.day = iso(y, m, +d);
      b.style.left = (GEO.lw + c * GEO.cw + 2) + 'px';
      b.style.width = (GEO.cw - 4) + 'px';
      b.style.top = (LANE_TOP + shown * LANE_H) + 'px';
      b.style.height = (LANE_H - 3) + 'px';
      b.textContent = '+' + hiddenByDay[d];
      row.appendChild(b);
    });
  }
}

/* ---- zoom / pan / rotate for the year board ---- */
const yearView = $('#viewYear'), wrap = $('#yearWrap');
function stageSize() { return { w: yearView.clientWidth, h: yearView.clientHeight }; }
function fitScale() {
  const s = stageSize(), b = boardSize(), pad = 8;
  const aw = s.w - pad * 2, ah = s.h - pad * 2;
  return state.rot ? Math.min(aw / b.h, ah / b.w) : Math.min(aw / b.w, ah / b.h);
}
function applyT() {
  wrap.style.transform = 'translate(' + state.tx + 'px,' + state.ty + 'px) rotate(' + state.rot + 'deg) scale(' + state.scale + ')';
  $('#btnRotate').classList.toggle('on', !!state.rot);
}
// board point -> stage point
function b2s(bx, by) {
  const k = state.scale;
  if (!state.rot) return { x: state.tx + k * bx, y: state.ty + k * by };
  return { x: state.tx + k * by, y: state.ty - k * bx };
}
// stage point -> board point
function s2b(sx, sy) {
  const k = state.scale;
  if (!state.rot) return { x: (sx - state.tx) / k, y: (sy - state.ty) / k };
  return { x: (state.ty - sy) / k, y: (sx - state.tx) / k };
}
function clampPan() {
  const s = stageSize(), b = boardSize(), k = state.scale;
  // bounding box of the transformed board in stage coords
  const fw = state.rot ? b.h * k : b.w * k, fh = state.rot ? b.w * k : b.h * k;
  // left/top of bbox: rot 0 -> (tx,ty); rot 90 -> (tx - b.h*k, ty)
  let left = state.tx;
  let top = state.rot ? state.ty - b.w * k : state.ty;
  const margin = 40;
  if (fw <= s.w) left = (s.w - fw) / 2; else left = clamp(left, s.w - fw - margin, margin);
  if (fh <= s.h) top = (s.h - fh) / 2; else top = clamp(top, s.h - fh - margin, margin);
  state.tx = left;
  state.ty = state.rot ? top + b.w * k : top;
}
function fit() { state.scale = fitScale(); state.fitted = true; state.tx = 0; state.ty = 0; clampPan(); applyT(); }
function zoomAt(factor, sx, sy) {
  const s = stageSize();
  if (sx == null) { sx = s.w / 2; sy = s.h / 2; }
  const minK = fitScale() * 0.6, maxK = 3;
  const nk = clamp(state.scale * factor, minK, maxK);
  const p = s2b(sx, sy);
  state.scale = nk;
  // keep board point p under (sx,sy)
  if (!state.rot) { state.tx = sx - nk * p.x; state.ty = sy - nk * p.y; }
  else { state.tx = sx - nk * p.y; state.ty = sy + nk * p.x; }
  state.fitted = Math.abs(nk - fitScale()) < 1e-4;
  clampPan(); applyT();
}
function setRotate(r) {
  // keep the board point at the stage center fixed
  const s = stageSize();
  const c = s2b(s.w / 2, s.h / 2);
  state.rot = r ? -90 : 0;
  if (state.fitted) { fit(); saveUI(); return; }
  if (!state.rot) { state.tx = s.w / 2 - state.scale * c.x; state.ty = s.h / 2 - state.scale * c.y; }
  else { state.tx = s.w / 2 - state.scale * c.y; state.ty = s.h / 2 + state.scale * c.x; }
  clampPan(); applyT(); saveUI();
}

const pointers = new Map();
let gesture = null;
function stagePt(ev) { const r = yearView.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
yearView.addEventListener('pointerdown', ev => {
  if (ev.pointerType === 'mouse' && ev.button !== 0) return;
  yearView.setPointerCapture(ev.pointerId);
  pointers.set(ev.pointerId, stagePt(ev));
  if (pointers.size === 1) gesture = { kind: 'pan', start: stagePt(ev), tx: state.tx, ty: state.ty, moved: false, target: ev.target };
  else if (pointers.size === 2) {
    const [a, b] = Array.from(pointers.values());
    gesture = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), k0: state.scale, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, moved: true };
  }
});
yearView.addEventListener('pointermove', ev => {
  if (!pointers.has(ev.pointerId) || !gesture) return;
  pointers.set(ev.pointerId, stagePt(ev));
  if (gesture.kind === 'pan' && pointers.size === 1) {
    const p = stagePt(ev);
    const dx = p.x - gesture.start.x, dy = p.y - gesture.start.y;
    if (Math.hypot(dx, dy) > 6) { gesture.moved = true; yearView.classList.add('drag'); }
    if (gesture.moved) { state.tx = gesture.tx + dx; state.ty = gesture.ty + dy; clampPan(); applyT(); }
  } else if (pointers.size >= 2) {
    const [a, b] = Array.from(pointers.values());
    if (gesture.kind !== 'pinch') { gesture = { kind: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), k0: state.scale, moved: true }; return; }
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    if (gesture.d0 > 0) {
      const target = gesture.k0 * d / gesture.d0;
      zoomAt(target / state.scale, mid.x, mid.y);
    }
    // pan with midpoint too
    if (gesture.mid) { state.tx += mid.x - gesture.mid.x; state.ty += mid.y - gesture.mid.y; clampPan(); applyT(); }
    gesture.mid = mid;
  }
});
function endPointer(ev) {
  if (!pointers.has(ev.pointerId)) return;
  pointers.delete(ev.pointerId);
  yearView.classList.remove('drag');
  if (gesture && pointers.size === 0) {
    if (gesture.kind === 'pan' && !gesture.moved && ev.type === 'pointerup') handleYearTap(gesture.target);
    gesture = null;
  } else if (pointers.size === 1) {
    const p = Array.from(pointers.values())[0];
    gesture = { kind: 'pan', start: p, tx: state.tx, ty: state.ty, moved: true };
  }
}
yearView.addEventListener('pointerup', endPointer);
yearView.addEventListener('pointercancel', endPointer);
yearView.addEventListener('wheel', ev => {
  ev.preventDefault();
  const p = stagePt(ev);
  if (ev.ctrlKey || ev.metaKey || !ev.shiftKey && Math.abs(ev.deltaY) >= Math.abs(ev.deltaX)) {
    zoomAt(Math.exp(-ev.deltaY * 0.0018), p.x, p.y);
  } else {
    state.tx -= ev.deltaX || ev.deltaY; clampPan(); applyT();
  }
}, { passive: false });

function handleYearTap(target) {
  const bar = target.closest('.bar');
  if (bar && bar.dataset.id) { openEditor(data.events.find(e => e.id === bar.dataset.id)); return; }
  if (bar && bar.dataset.day) { openDay(bar.dataset.day); return; }
  const ml = target.closest('.yb-mlab');
  if (ml) { state.cursor = iso(state.year, +ml.dataset.month, 1); setView('month'); return; }
  const cell = target.closest('.cell[data-day]');
  if (cell) { const day = cell.dataset.day; if (eventsOn(day).length) openDay(day); else openEditor(null, day); }
}

/* ---------------- month / week / day ---------------- */
function weekStart(s) { const d = parseISO(s); d.setDate(d.getDate() - wdMon(d)); return toISO(d); }
function pillHTML(e, day, colIdx) {
  const cl = e.start < day && colIdx !== 0 ? ' cont-l' : '';
  const cr = e.end > day && colIdx !== 6 ? ' cont-r' : '';
  return '<span class="pill' + cl + cr + '" data-id="' + esc(e.id) + '" style="background:' + COLOR[e.color].hex + '">' + esc(e.title) + '</span>';
}
function renderMonth() {
  const c = parseISO(state.cursor), y = c.getFullYear(), m = c.getMonth(), t = todayISO();
  let h = '<div class="m-wrap"><div class="m-title">' + MONTH_LONG[m] + ' ' + y + '</div><div class="m-grid">';
  WD.forEach((w, i) => h += '<div class="m-h' + (i >= 5 ? ' we' : '') + '">' + w + '</div>');
  const first = weekStart(iso(y, m, 1));
  for (let i = 0; i < 42; i++) {
    const day = addDays(first, i), d = parseISO(day), col = i % 7;
    if (i === 35 && d.getMonth() !== m && parseISO(addDays(first, 35)).getMonth() !== m) break;
    const out = d.getMonth() !== m;
    const evs = eventsOn(day);
    h += '<div class="m-cell' + (col >= 5 ? ' we' : '') + (out ? ' out' : '') + (day === t ? ' today' : '') + '" data-day="' + day + '"><div class="dn">' + d.getDate() + '</div>';
    evs.slice(0, 3).forEach(e => h += pillHTML(e, day, col));
    if (evs.length > 3) h += '<span class="pill" style="background:#fff">+' + (evs.length - 3) + ' more</span>';
    h += '</div>';
  }
  h += '</div></div>';
  $('#viewMonth').innerHTML = h;
}
function renderWeek() {
  const ws = weekStart(state.cursor), t = todayISO();
  const we = addDays(ws, 6);
  let h = '<div class="w-wrap"><div class="w-title">' + fmtDay(ws, { month: 'short', day: 'numeric' }) + ' – ' + fmtDay(we, { month: 'short', day: 'numeric', year: 'numeric' }) + '</div><div class="w-grid">';
  for (let i = 0; i < 7; i++) {
    const day = addDays(ws, i), d = parseISO(day);
    h += '<div class="w-col' + (i >= 5 ? ' we' : '') + (day === t ? ' today' : '') + '" data-day="' + day + '"><div class="w-h">' + WD[i] + ' ' + (d.getMonth() + 1) + '/' + d.getDate() + '</div><div class="w-events">';
    eventsOn(day).forEach(e => {
      h += '<div class="ev" data-id="' + esc(e.id) + '" style="background:' + COLOR[e.color].hex + '">' + esc(e.title) + (e.start !== e.end ? '<small>' + esc(fmtDay(e.start, { month: 'short', day: 'numeric' })) + ' – ' + esc(fmtDay(e.end, { month: 'short', day: 'numeric' })) + '</small>' : '') + '</div>';
    });
    h += '</div></div>';
  }
  h += '</div></div>';
  $('#viewWeek').innerHTML = h;
}
function eventCard(e) {
  return '<div class="d-card" data-id="' + esc(e.id) + '"><div class="stripe" style="background:' + COLOR[e.color].hex + '"></div><div class="body"><h3>' + esc(e.title) + '</h3><div class="meta">' + esc(fmtRange(e)) + ' · ' + esc(data.legend[e.color] || COLOR[e.color].name) + (e.category && e.category !== (data.legend[e.color] || COLOR[e.color].name) ? ' · ' + esc(e.category) : '') + '</div>' + (e.notes ? '<div class="notes">' + esc(e.notes) + '</div>' : '') + '</div></div>';
}
function renderDay() {
  const day = state.cursor, evs = eventsOn(day);
  let h = '<div class="d-wrap"><div class="d-title">' + esc(fmtDay(day, { weekday: 'long', month: 'long', day: 'numeric' })) + '</div><div class="d-sub">' + parseISO(day).getFullYear() + (day === todayISO() ? ' · Today' : '') + '</div>';
  if (!evs.length) h += '<div class="d-empty">Nothing planned for this day yet.</div>';
  evs.forEach(e => h += eventCard(e));
  h += '<button class="btn primary d-add" id="dayViewAdd"><span class="ic">+</span><span class="lb">Add Note</span></button></div>';
  $('#viewDay').innerHTML = h;
}

/* ---------------- view switching ---------------- */
function setView(v) {
  state.view = v;
  if (v !== 'year') { const c = parseISO(state.cursor); if (c.getFullYear() !== state.year) state.cursor = state.year + '-01-01'; }
  saveUI(); renderAll();
}
function renderView() {
  ['year', 'month', 'week', 'day'].forEach(v => $('#view' + v[0].toUpperCase() + v.slice(1)).hidden = state.view !== v);
  $$('.seg-btn').forEach(b => b.setAttribute('aria-selected', b.dataset.view === state.view ? 'true' : 'false'));
  const isYear = state.view === 'year';
  $('#zoomgrp').style.display = isYear ? '' : 'none';
  $('#btnRotate').style.display = isYear ? '' : 'none';
  $('#navgrp').style.display = isYear ? 'none' : '';
  if (state.view === 'month') renderMonth();
  if (state.view === 'week') renderWeek();
  if (state.view === 'day') renderDay();
  if (isYear) { tuneRows(); renderYear(); if (state.fitted) fit(); else { clampPan(); applyT(); } }
  const hint = $('#hint');
  hint.hidden = !(isYear && data.events.length === 0);
}
function renderAll() {
  fillYears();
  $('#titleYear').textContent = state.year;
  renderLegend();
  renderView();
}

function nav(dir) {
  const c = parseISO(state.cursor);
  if (state.view === 'month') { c.setDate(1); c.setMonth(c.getMonth() + dir); }
  else if (state.view === 'week') c.setDate(c.getDate() + 7 * dir);
  else c.setDate(c.getDate() + dir);
  state.cursor = toISO(c); state.year = c.getFullYear(); saveUI(); renderAll();
}

/* ---------------- sheets ---------------- */
let openSheetEl = null;
let sheetOpenedAt = 0;
function openSheet(el) { closeSheet(); sheetOpenedAt = performance.now(); openSheetEl = el; $('#sheetBack').hidden = false; el.hidden = false; }
function closeSheet() { if (openSheetEl) openSheetEl.hidden = true; openSheetEl = null; $('#sheetBack').hidden = true; }
// ignore the synthetic click that follows the tap which opened the sheet
$('#sheetBack').addEventListener('click', () => { if (performance.now() - sheetOpenedAt < 450) return; closeSheet(); });
$$('[data-close]').forEach(b => b.addEventListener('click', closeSheet));
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

let daySheetDay = null;
function openDay(day) {
  daySheetDay = day;
  state.cursor = day;
  $('#dayTitle').textContent = fmtDay(day, { weekday: 'short', month: 'long', day: 'numeric', year: 'numeric' });
  const evs = eventsOn(day);
  $('#dayList').innerHTML = evs.length ? evs.map(e => '<div class="day-item" data-id="' + esc(e.id) + '"><span class="dot" style="background:' + COLOR[e.color].hex + '"></span><div><div class="t">' + esc(e.title) + '</div><div class="s">' + esc(fmtRange(e)) + (e.category && e.category !== (data.legend[e.color] || COLOR[e.color].name) ? ' · ' + esc(e.category) : '') + '</div></div></div>').join('') : '<p class="muted">Nothing planned for this day yet.</p>';
  openSheet($('#daySheet'));
}
$('#dayList').addEventListener('click', ev => { const it = ev.target.closest('.day-item'); if (it) openEditor(data.events.find(e => e.id === it.dataset.id)); });
$('#dayAdd').addEventListener('click', () => openEditor(null, daySheetDay));
$('#dayOpenDay').addEventListener('click', () => { closeSheet(); state.year = +daySheetDay.slice(0, 4); setView('day'); });

let editing = null, editColor = 'yellow';
function renderSwatches() {
  $('#fColors').innerHTML = COLORS.map(c => '<button type="button" class="sw' + (c.id === editColor ? ' sel' : '') + '" data-color="' + c.id + '" style="background:' + c.hex + '" aria-label="' + esc(data.legend[c.id] || c.name) + '">' + esc(data.legend[c.id] || c.name) + '</button>').join('');
  $('#catList').innerHTML = COLORS.map(c => '<option value="' + esc(data.legend[c.id] || c.name) + '">').join('');
}
$('#fColors').addEventListener('click', ev => { const b = ev.target.closest('.sw'); if (!b) return; editColor = b.dataset.color; renderSwatches(); });
function openEditor(ev, day) {
  editing = ev || null;
  const d = day || state.cursor || todayISO();
  $('#editTitle').textContent = ev ? 'Edit Note' : 'New Note';
  $('#fTitle').value = ev ? ev.title : '';
  $('#fStart').value = ev ? ev.start : d;
  $('#fEnd').value = ev ? ev.end : d;
  $('#fNotes').value = ev ? ev.notes : '';
  $('#fCat').value = ev ? ev.category : '';
  editColor = ev ? ev.color : 'yellow';
  renderSwatches();
  $('#editDelete').hidden = !ev;
  openSheet($('#editSheet'));
  setTimeout(() => { try { $('#fTitle').focus({ preventScroll: true }); } catch (e) {} }, 50);
}
$('#fStart').addEventListener('change', () => { if ($('#fEnd').value < $('#fStart').value) $('#fEnd').value = $('#fStart').value; });
$('#editSave').addEventListener('click', () => {
  const title = $('#fTitle').value.trim();
  const start = $('#fStart').value; let end = $('#fEnd').value || start;
  if (!title) { toast('Add a title'); $('#fTitle').focus(); return; }
  if (!start) { toast('Pick a start date'); return; }
  if (end < start) end = start;
  const rec = { title, start, end, color: editColor, notes: $('#fNotes').value.trim(), category: $('#fCat').value.trim(), updatedAt: Date.now() };
  if (editing) Object.assign(editing, rec, { demo: false });
  else data.events.push(Object.assign({ id: uid(), demo: false }, rec));
  save(); closeSheet(); renderAll();
  toast(editing ? 'Note saved' : 'Note added');
});
$('#editForm').addEventListener('submit', e => { e.preventDefault(); $('#editSave').click(); });
$('#editDelete').addEventListener('click', () => {
  if (!editing) return;
  data.events = data.events.filter(e => e.id !== editing.id);
  save(); closeSheet(); renderAll(); toast('Note deleted');
});

function openLegendEdit() {
  $('#legendEdit').innerHTML = COLORS.map(c => '<div class="leg-row"><span class="dot" style="background:' + c.hex + '"></span><input maxlength="24" data-color="' + c.id + '" value="' + esc(data.legend[c.id] || c.name) + '" aria-label="Name for this color"></div>').join('');
  openSheet($('#legendSheet'));
}
$('#legendEdit').addEventListener('input', ev => { const i = ev.target.closest('input[data-color]'); if (!i) return; data.legend[i.dataset.color] = i.value.slice(0, 24); save(); renderLegend(); });

/* month/week/day taps */
function listTap(container, viewAfterDay) {
  container.addEventListener('click', ev => {
    const pill = ev.target.closest('[data-id]');
    if (pill) { openEditor(data.events.find(e => e.id === pill.dataset.id)); return; }
    if (ev.target.closest('#dayViewAdd')) { openEditor(null, state.cursor); return; }
    const cell = ev.target.closest('[data-day]');
    if (cell) { const day = cell.dataset.day; state.cursor = day; if (eventsOn(day).length) openDay(day); else if (viewAfterDay) { state.year = +day.slice(0, 4); setView('day'); } else openEditor(null, day); }
  });
}
listTap($('#viewMonth'), true);
listTap($('#viewWeek'), true);
$('#viewDay').addEventListener('click', ev => {
  const c = ev.target.closest('[data-id]');
  if (c) { openEditor(data.events.find(e => e.id === c.dataset.id)); return; }
  if (ev.target.closest('#dayViewAdd')) openEditor(null, state.cursor);
});

/* ---------------- demo ---------------- */
function demoEvents(y) {
  const mk = (title, s, e, color, category) => ({ id: 'demo-' + uid(), title, start: y + s, end: y + e, color, category: category || '', notes: '', demo: true, updatedAt: Date.now() });
  return [
    mk('MEXICO', '-06-12', '-06-19', 'orange', 'Trips'),
    mk('SKI TRIP', '-01-15', '-01-18', 'yellow', 'Trips'),
    mk('Date Night', '-02-14', '-02-14', 'pink', 'Date Night'),
    mk('Family BBQ', '-07-04', '-07-04', 'green', 'Family'),
    mk('Birthday', '-08-21', '-08-21', 'purple', 'Birthdays'),
    mk('Dentist', '-03-09', '-03-09', 'teal', 'Health'),
    mk('Work Trip', '-09-20', '-09-23', 'blue', 'Work'),
    mk('Concert', '-10-30', '-10-30', 'red', 'Important'),
    mk('Thanksgiving', '-11-25', '-11-28', 'green', 'Family'),
    mk('Holidays', '-12-23', '-12-31', 'red', 'Family'),
    mk('Beach Day', '-05-22', '-05-22', 'yellow', 'Plans'),
    mk('Camping', '-04-16', '-04-18', 'teal', 'Trips'),
  ];
}
function loadDemo() {
  if (data.events.some(e => e.demo)) { toast('Demo already loaded'); return; }
  data.events.push(...demoEvents(state.year));
  save(); renderAll(); toast('Demo notes added');
}
function clearDemo() { data.events = data.events.filter(e => !e.demo); save(); renderAll(); toast('Demo notes removed'); }

/* ---------------- share (link carries a copy) ---------------- */
function b64url(bytes) { let s = ''; bytes.forEach(b => s += String.fromCharCode(b)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64url(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
async function pack(obj) {
  const json = JSON.stringify(obj);
  if (window.CompressionStream) {
    const cs = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const buf = new Uint8Array(await new Response(cs).arrayBuffer());
    return 'z' + b64url(buf);
  }
  return 'j' + b64url(new TextEncoder().encode(json));
}
async function unpack(str) {
  const kind = str[0], bytes = unb64url(str.slice(1));
  if (kind === 'z') {
    const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return JSON.parse(await new Response(ds).text());
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}
function sharePayload() { return { v: 1, events: data.events.filter(e => !e.demo || true).map(({ id, title, start, end, color, notes, category, updatedAt }) => ({ id, title, start, end, color, notes, category, updatedAt })), legend: data.legend }; }
async function makeLink() {
  const code = await pack(sharePayload());
  const url = location.origin + location.pathname + '#cal=' + code;
  $('#shareOut').value = url; $('#shareOut').hidden = false;
  $('#shareCopy').hidden = false;
  $('#shareSend').hidden = !(navigator.share);
  return url;
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch (e) {}
  try { const ta = $('#shareOut'); ta.hidden = false; ta.select(); return document.execCommand('copy'); } catch (e) { return false; }
}
let pendingImport = null;
async function offerImport(code) {
  try {
    const obj = await unpack(code);
    const n = normalize(obj);
    pendingImport = n;
    $('#importInfo').textContent = 'This link holds ' + n.events.length + ' note' + (n.events.length === 1 ? '' : 's') + '. Merge adds them to your calendar. Replace swaps your calendar for this copy.';
    openSheet($('#importSheet'));
  } catch (e) { toast('That link could not be read'); }
}
function applyImport(mode) {
  if (!pendingImport) return;
  if (mode === 'replace') { data = normalize(pendingImport); }
  else {
    const ids = new Map(data.events.map(e => [e.id, e]));
    pendingImport.events.forEach(e => { const cur = ids.get(e.id); if (!cur) data.events.push(e); else if ((e.updatedAt || 0) >= (cur.updatedAt || 0)) Object.assign(cur, e); });
    if (pendingImport.legend) data.legend = Object.assign({}, data.legend, pendingImport.legend);
  }
  pendingImport = null;
  save(); closeSheet(); renderAll(); toast(mode === 'replace' ? 'Calendar replaced' : 'Notes merged');
}
function checkHash() {
  const m = /#cal=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (m) { history.replaceState(null, '', location.pathname + location.search); offerImport(m[1]); }
}
function extractCode(text) { const m = /#cal=([A-Za-z0-9_-]+)/.exec(text || ''); return m ? m[1] : ((text || '').trim().match(/^[zj][A-Za-z0-9_-]+$/) ? text.trim() : null); }

function openShare() {
  $('#shareOut').hidden = true; $('#shareCopy').hidden = true; $('#shareSend').hidden = true; $('#shareMsg').textContent = '';
  $('#shareClearDemo').hidden = !data.events.some(e => e.demo);
  $('#shareDemo').hidden = data.events.some(e => e.demo);
  openSheet($('#shareSheet'));
}

/* ---------------- wiring ---------------- */
$$('.seg-btn').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
$('#yearPrev').addEventListener('click', () => setYear(state.year - 1));
$('#yearNext').addEventListener('click', () => setYear(state.year + 1));
$('#yearSel').addEventListener('change', e => setYear(+e.target.value));
$('#navPrev').addEventListener('click', () => nav(-1));
$('#navNext').addEventListener('click', () => nav(1));
$('#navToday').addEventListener('click', () => { state.cursor = todayISO(); state.year = new Date().getFullYear(); saveUI(); renderAll(); });
$('#zoomIn').addEventListener('click', () => zoomAt(1.35));
$('#zoomOut').addEventListener('click', () => zoomAt(1 / 1.35));
$('#zoomFit').addEventListener('click', fit);
$('#btnRotate').addEventListener('click', () => setRotate(!state.rot));
$('#btnAdd').addEventListener('click', () => {
  const t = todayISO();
  const day = state.view === 'year' ? (t.slice(0, 4) === String(state.year) ? t : state.year + '-01-01') : state.cursor;
  openEditor(null, day);
});
$('#btnDemo').addEventListener('click', loadDemo);
$('#btnShare').addEventListener('click', openShare);
$('#shareDemo').addEventListener('click', () => { loadDemo(); openShare(); });
$('#shareClearDemo').addEventListener('click', () => { clearDemo(); openShare(); });
$('#shareMake').addEventListener('click', async () => { await makeLink(); $('#shareMsg').textContent = 'Link ready. Copy it or send it.'; });
$('#shareCopy').addEventListener('click', async () => { const ok = await copyText($('#shareOut').value); $('#shareMsg').textContent = ok ? 'Link copied.' : 'Copy failed. Select the link and copy it.'; });
$('#shareSend').addEventListener('click', async () => { try { await navigator.share({ title: 'Big Calendar', url: $('#shareOut').value }); } catch (e) {} });
$('#shareLoad').addEventListener('click', () => { const c = extractCode($('#shareIn').value); if (!c) { $('#shareMsg').textContent = 'Paste a full shared link first.'; return; } offerImport(c); });
$('#shareFile').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(sharePayload(), null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'big-calendar.json'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
$('#shareFileIn').addEventListener('change', async e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  try { pendingImport = normalize(JSON.parse(await f.text())); $('#importInfo').textContent = 'This file holds ' + pendingImport.events.length + ' notes. Merge adds them to your calendar. Replace swaps your calendar for this copy.'; openSheet($('#importSheet')); }
  catch (err) { toast('That file could not be read'); }
  e.target.value = '';
});
$('#importMerge').addEventListener('click', () => applyImport('merge'));
$('#importReplace').addEventListener('click', () => applyImport('replace'));
window.addEventListener('hashchange', checkHash);
window.addEventListener('storage', e => { if (e.key === KEY) { data = load(); renderAll(); } });

let rsT;
function onResize() {
  clearTimeout(rsT);
  rsT = setTimeout(() => { if (state.view === 'year') { tuneRows(); renderYear(); if (state.fitted) fit(); else { clampPan(); applyT(); } } }, 60);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', onResize);

// debug/testing hook (read-only helpers)
window.BigCalendar = { state, getData: () => data, fit, b2s, s2b };

renderAll();
checkHash();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
})();
