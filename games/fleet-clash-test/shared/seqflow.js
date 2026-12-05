// Turn engine shared by the take-turns concepts (A Salvo, B Cube).
// Room layout under fleetClash/rooms/<code>/g<game>:  ready/{p1,p2} · mv/m<k> (shots) · rs/m<k> (answers) · reveal/{p}
// The defender's phone answers every shot, so a hidden board never leaves its phone.
// R (rules) must provide: history, moverOf, resolve, randomFleet, botMove, isHit.
// hooks: reset(), place(), applyResult(h, instant) → Promise, aim(hist, isNewTurn, instant), foeTurn(), waitFoeReady(), over(won, hist)
import { voteRematch, maybeStartRematch } from './lobby.js';

export function seqFlow({ R, modeKey, room, me, bot, hooks }) {
  const opp = me === 'p1' ? 'p2' : 'p1';
  const S = { g: 0, first: 'p1', mirror: null, ships: null, phase: 'idle', applied: 0, busy: false, instant: false, aimK: -1, over: false, written: new Set() };
  const gd = () => (S.mirror && S.mirror['g' + S.g]) || {};
  const hist = () => R.history(gd(), S.first);
  const key = () => (bot ? null : `fleetClash:${modeKey}:${room.code}:${S.g}:${me}`);
  const hitsOf = (h, p) => new Set(h.filter((x) => x.by === p && x.rs).flatMap((x) => x.rs.cells.filter((c) => R.isHit(c[1])).map((c) => c[0])));

  function save() { const k = key(); if (k) localStorage.setItem(k, JSON.stringify(S.ships)); }
  function load() { const k = key(); try { return k ? JSON.parse(localStorage.getItem(k)) : null; } catch (e) { return null; } }

  function reset(g) {
    Object.assign(S, { g, first: g % 2 ? 'p1' : 'p2', applied: 0, busy: false, aimK: -1, over: false });
    S.written.clear();
    hooks.reset();
    const saved = load();
    if (gd().ready?.[me] && saved) { S.ships = saved; S.phase = 'battle'; S.instant = true; hooks.ships(S.ships); }
    else { S.ships = R.randomFleet(); S.phase = 'place'; hooks.ships(S.ships); hooks.place(); }
  }

  async function step() {
    if (S.busy || !S.mirror || S.phase !== 'battle') return;
    const d = gd();
    if (!d.ready?.[me]) return;
    if (!d.ready?.[opp]) { hooks.waitFoeReady(); return; }
    const h = hist();
    for (const x of h) if (x.by === opp && !x.rs && !S.written.has(x.k)) {
      S.written.add(x.k);
      room.put(`g${S.g}/rs/m${x.k}`, R.resolve(S.ships, hitsOf(h, opp), x.mv));
    }
    if (S.applied < h.length && h[S.applied].rs) {
      S.busy = true;
      try { await hooks.applyResult(h[S.applied], S.instant); } finally { S.applied++; S.busy = false; }
      return step();
    }
    const last = h.at(-1);
    if (last && last.rs && last.rs.dead) {
      S.instant = false;
      if (!S.over) { S.over = true; S.phase = 'over'; room.patch(`g${S.g}/reveal`, { [me]: S.ships }); hooks.over(last.by === me, h); }
      return;
    }
    if (last && !last.rs) return;
    if (R.moverOf(h.length, S.first) === me) { if (S.aimK !== h.length) { S.aimK = h.length; hooks.aim(h, true, S.instant); } }
    else hooks.foeTurn();
    S.instant = false;
  }

  // practice bot plays p2 inside the local room
  const B = { g: 0, ships: null, done: new Set(), moving: new Set() };
  function botTick(m) {
    const bg = m.meta.g, d = m['g' + bg] || {}, first = bg % 2 ? 'p1' : 'p2';
    if (B.g !== bg) { B.g = bg; B.ships = R.randomFleet(); B.done.clear(); B.moving.clear(); room.patch(`g${bg}/ready`, { p2: true }); }
    if (m.rm?.p1 === bg && m.rm?.p2 !== bg) voteRematch(room, 'p2', bg);
    if (!d.ready?.p1 || !d.ready?.p2) return;
    const h = R.history(d, first);
    for (const x of h) if (x.by === 'p1' && !x.rs && !B.done.has(x.k)) { B.done.add(x.k); room.put(`g${bg}/rs/m${x.k}`, R.resolve(B.ships, hitsOf(h, 'p1'), x.mv)); }
    const last = h.at(-1);
    if (last && (!last.rs || last.rs.dead)) return;
    const k = h.length;
    if (R.moverOf(k, first) === 'p2' && !B.moving.has(k)) { B.moving.add(k); setTimeout(() => room.put(`g${bg}/mv/m${k}`, R.botMove(h, 'p2')), 1800); }
  }

  return {
    S, gd, hist, opp, save,
    get busy() { return S.busy; },
    onMirror(m) {
      S.mirror = m; if (!m || !m.meta) return;
      if (m.meta.g !== S.g) reset(m.meta.g);
      maybeStartRematch(room, me, m);
      if (bot) botTick(m);
      step();
    },
    async ready() { save(); S.phase = 'battle'; await room.patch(`g${S.g}/ready`, { [me]: true }); },
    fire(mv) { return room.put(`g${S.g}/mv/m${hist().length}`, mv); },
    rematch() { return voteRematch(room, me, S.g); },
    step,
  };
}
