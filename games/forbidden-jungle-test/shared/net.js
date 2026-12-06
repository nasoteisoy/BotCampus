// Room transport for Forbidden Jungle (fan version), adapted from Fleet Clash. Two kinds share one API:
//   firebaseRoom(code): the shared Realtime Database (REST + streaming) under forbiddenJungle/rooms/<code>
//   localRoom():        an in-memory room for solo play (one phone runs both adventurers)
// API: get(path) · put(path, v) · patch(path, v) · listen(cb(mirror)) → stop()
const DB = 'https://chummy-games-default-rtdb.firebaseio.com/forbiddenJungle/rooms/';

export function makeCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => A[Math.floor(Math.random() * A.length)]).join('');
}
export function playerId() {
  let id = localStorage.getItem('forbiddenJungle:pid');
  if (!id) { id = Math.random().toString(36).slice(2, 10); localStorage.setItem('forbiddenJungle:pid', id); }
  return id;
}

function setAt(root, path, data) {
  const parts = path.split('/').filter(Boolean);
  if (!parts.length) return data;
  if (root === null || typeof root !== 'object') root = {};
  let o = root;
  for (let i = 0; i < parts.length - 1; i++) {
    if (o[parts[i]] === null || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
    o = o[parts[i]];
  }
  const last = parts[parts.length - 1];
  if (data === null) delete o[last]; else o[last] = data;
  return root;
}
const getAt = (root, path) => path.split('/').filter(Boolean).reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), root);

export function firebaseRoom(code) {
  const url = (path) => DB + code + (path ? '/' + path : '') + '.json';
  async function req(method, path, body) {
    const r = await fetch(url(path), { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    if (!r.ok) throw new Error('server ' + r.status);
    return r.json();
  }
  return {
    code, online: true,
    get: (path) => req('GET', path),
    put: (path, v) => req('PUT', path, v),
    patch: (path, v) => req('PATCH', path, v),
    listen(cb) {
      let mirror = null, es = null, stopped = false;
      const open = () => {
        es = new EventSource(url(''));
        es.addEventListener('put', (e) => { try { const d = JSON.parse(e.data); mirror = setAt(mirror, d.path, d.data); cb(mirror); } catch (x) { /* bad frame */ } });
        es.addEventListener('patch', (e) => {
          try { const d = JSON.parse(e.data); for (const k of Object.keys(d.data || {})) mirror = setAt(mirror, d.path.replace(/\/$/, '') + '/' + k, d.data[k]); cb(mirror); } catch (x) { /* bad frame */ }
        });
        es.onerror = () => { if (stopped) return; es.close(); setTimeout(() => { if (!stopped) open(); }, 1500); };
      };
      open();
      // Safety net: a phone's event stream can go quiet without any error (network switch, sleeping tab). Every 5s check the room itself;
      // if it differs from what the stream told us, adopt it and open a fresh stream.
      const poll = setInterval(async () => {
        if (stopped || document.visibilityState === 'hidden') return;
        try {
          const d = await req('GET', '');
          if (stopped || JSON.stringify(d) === JSON.stringify(mirror)) return;
          if (d && mirror && d.st && mirror.st && d.st.v === mirror.st.v && d.meta?.g === mirror.meta?.g && JSON.stringify(d.rm) === JSON.stringify(mirror.rm)) return; // only presence/ping noise differs
          mirror = d; cb(mirror); if (es) es.close(); open();
        } catch (x) { /* offline: try again next tick */ }
      }, 5000);
      return () => { stopped = true; clearInterval(poll); if (es) es.close(); };
    },
  };
}

export function localRoom() {
  let store = null;
  const subs = new Set();
  const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  const emit = () => { const snap = clone(store); setTimeout(() => subs.forEach((cb) => cb(clone(snap))), 0); };
  return {
    code: 'BOT', online: false,
    get: async (path) => clone(getAt(store, path)),
    put: async (path, v) => { store = setAt(store, path, clone(v)); emit(); return v; },
    patch: async (path, v) => { for (const k of Object.keys(v)) store = setAt(store, (path ? path + '/' : '') + k, clone(v[k])); emit(); return v; },
    listen(cb) { subs.add(cb); setTimeout(() => cb(clone(store)), 0); return () => subs.delete(cb); },
  };
}
