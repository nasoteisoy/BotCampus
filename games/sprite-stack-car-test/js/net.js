// Online rooms on the shared chummy-games Realtime Database (REST + streaming), same pattern as Spectre Spire.
//   spriteStackRace/rooms/<code>/meta        {host, track, laps, round, phase:'lobby'|'race', goAt, v}
//   spriteStackRace/rooms/<code>/lobby/<id>  {n: name, c: colour, j: joined, t: last seen, b: 1 for a friend-bot}
//   spriteStackRace/rooms/<code>/p/<id>      {x,y,a,v,sv,P,lap,cp,fin,bo,dr,r,ts} ~15x/second from that car
(function (root) {
'use strict';
const DB = 'https://chummy-games-default-rtdb.firebaseio.com/spriteStackRace/rooms/';
const url = (code, path) => DB + code + (path ? '/' + path : '') + '.json';
async function req(method, code, path, body, keep) {
  const r = await fetch(url(code, path), { method, keepalive: !!keep, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!r.ok) throw new Error('net ' + r.status);
  return r.json();
}
const SV = { '.sv': 'timestamp' };
const api = {
  SV,
  get: (c, p) => req('GET', c, p),
  // codes only (no pose payloads). used by the main-menu room list.
  async listCodes() {
    const r = await fetch(DB.replace(/\/$/, '') + '.json?shallow=true');
    if (!r.ok) throw new Error('net ' + r.status);
    const data = await r.json();
    return data && typeof data === 'object' ? Object.keys(data) : [];
  },
  put: (c, p, v) => req('PUT', c, p, v),
  patch: (c, p, v) => req('PATCH', c, p, v),
  del: (c, p, keep) => req('DELETE', c, p, undefined, keep),
  makeCode() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; return Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join(''); },
  makeId() { return Math.random().toString(36).slice(2, 10); },
  // live mirror of a path; onChange(mirror) on every update. Returns a close function.
  listen(code, path, onChange, onState) {
    const es = new EventSource(url(code, path));
    let mirror = null, closed = false;
    const emit = v => { if (!closed) onChange(v); };
    const setAt = (p, data) => {
      const parts = p.split('/').filter(Boolean);
      if (!parts.length) { mirror = data; return; }
      if (mirror === null || typeof mirror !== 'object') mirror = {};
      let o = mirror;
      for (let i = 0; i < parts.length - 1; i++) { if (o[parts[i]] === null || typeof o[parts[i]] !== 'object') o[parts[i]] = {}; o = o[parts[i]]; }
      if (data === null) delete o[parts[parts.length - 1]]; else o[parts[parts.length - 1]] = data;
    };
    es.addEventListener('put', e => { if (closed) return; try { const d = JSON.parse(e.data); setAt(d.path, d.data); emit(mirror); } catch (x) { /* bad frame */ } });
    es.addEventListener('patch', e => { if (closed) return; try { const d = JSON.parse(e.data); for (const k of Object.keys(d.data || {})) setAt(d.path.replace(/\/$/, '') + '/' + k, d.data[k]); emit(mirror); } catch (x) { /* bad frame */ } });
    es.addEventListener('cancel', () => emit(null));
    es.onopen = () => { if (!closed && onState) onState(true); };
    es.onerror = () => { if (!closed && onState) onState(false); };
    return () => { closed = true; es.close(); };
  },

  // one request in flight, newest value wins; keyed merge so several cars share one PATCH
  makePatcher(code, path) {
    let flying = false, pend = null, fails = 0, closed = false;
    const pump = () => {
      if (flying || !pend || closed) return;
      const v = pend; pend = null; flying = true;
      api.patch(code, path, v).then(() => { fails = 0; }).catch(() => { fails++; }).finally(() => { flying = false; pump(); });
    };
    return { send(k, v) { pend = pend || {}; pend[k] = v; pump(); }, close() { closed = true; }, get fails() { return fails; } };
  },
};
root.SSNet = api;
})(window);
