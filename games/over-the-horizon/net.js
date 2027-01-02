// Over the Horizon r1: Firebase Realtime Database multiplayer (chummy-games / overTheHorizon).
// Public list of open battles (no room numbers or codes), optional password, saveable and resumable.
// Same pattern as the other lobby games: the host runs the battle and writes state; the guest writes orders.
(function () {
  const DB = 'https://chummy-games-default-rtdb.firebaseio.com';
  const BRANCH = 'overTheHorizon';
  const ID_OK = /^[A-Za-z0-9_-]{6,40}$/;

  function clientId() {
    try {
      let id = localStorage.getItem('oth_client_id');
      if (!id) { id = 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); localStorage.setItem('oth_client_id', id); }
      return id;
    } catch (_) { return 'p_' + Math.random().toString(36).slice(2, 10); }
  }

  function hashPassword(pw) {
    pw = String(pw || '').trim();
    if (!pw) return '';
    let h = 2166136261 >>> 0;
    for (let i = 0; i < pw.length; i++) { h ^= pw.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return 'h' + h.toString(16);
  }

  async function rtdb(method, path, body) {
    const opts = { method, headers: {}, cache: 'no-store' };
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    const res = await fetch(DB + '/' + BRANCH + '/' + path + '.json', opts);
    if (!res.ok) throw new Error('Network ' + res.status);
    return res.json();
  }
  const safeId = id => { if (!ID_OK.test(String(id))) throw new Error('Battle not found'); return id; };

  window.FBNet = {
    clientId: clientId(),

    async listGames() {
      const data = await rtdb('GET', 'lobby');
      if (!data || typeof data !== 'object') return [];
      const now = Date.now(), list = [];
      for (const [id, g] of Object.entries(data)) {
        if (!g || typeof g !== 'object' || !ID_OK.test(id)) continue;
        if (g.status === 'done') continue;
        // Open battles whose host walked away, and unsaved battles idle for a day, drop off the list.
        if (g.status === 'open' && now - (g.hostSeen || g.updatedAt || 0) > 90000) continue;
        if (g.status !== 'saved' && now - (g.updatedAt || g.createdAt || 0) > 86400000) continue;
        list.push(Object.assign({ id }, g));
      }
      list.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
      return list;
    },

    async createGame({ name, password = '', saved = null }) {
      const id = 'g_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      const now = Date.now(), pwHash = hashPassword(password);
      const cleanName = String(name || 'Battle').trim().slice(0, 28) || 'Battle';
      const lobbyEntry = { name: cleanName, hasPassword: !!pwHash, status: 'open', hostId: this.clientId, guestId: '', createdAt: now, updatedAt: now, hostSeen: now };
      const gameDoc = {
        meta: { name: cleanName, pwHash, hostId: this.clientId, guestId: '', hostSeen: now, guestSeen: 0, status: 'open', ack: 0 },
        saved: saved ? JSON.stringify(saved) : null, state: null, guestOrders: null,
      };
      await Promise.all([rtdb('PUT', 'games/' + id, gameDoc), rtdb('PUT', 'lobby/' + id, lobbyEntry)]);
      return { id, role: 'host', name: cleanName };
    },

    // Join, or come back to, a battle. Returns role 'host' for the original host, 'guest' otherwise.
    async joinGame(gameId, password = '') {
      safeId(gameId);
      const game = await rtdb('GET', 'games/' + gameId);
      if (!game || !game.meta) throw new Error('That battle has closed.');
      const meta = game.meta, now = Date.now();
      if (meta.status === 'done') throw new Error('That battle is over.');
      if (meta.pwHash && meta.pwHash !== hashPassword(password)) throw new Error('Wrong password');
      let saved = null; try { saved = game.saved ? JSON.parse(game.saved) : null; } catch (_) { }
      if (meta.hostId === this.clientId) {
        const st = meta.guestId ? 'playing' : 'open';
        await Promise.all([
          rtdb('PATCH', 'games/' + gameId + '/meta', { hostSeen: now, status: st }),
          rtdb('PATCH', 'lobby/' + gameId, { updatedAt: now, hostSeen: now, status: st }),
        ]);
        return { id: gameId, role: 'host', name: meta.name, saved, guestId: meta.guestId || '', guestName: meta.guestName || '', ack: +meta.ack || 0 };
      }
      if (meta.guestId && meta.guestId !== this.clientId && now - (meta.guestSeen || 0) < 25000) throw new Error('That battle is full.');
      const guestName = String(password && password.guestName || '').slice(0, 16);
      await Promise.all([
        rtdb('PATCH', 'games/' + gameId + '/meta', { guestId: this.clientId, guestSeen: now, status: 'playing' }),
        rtdb('PATCH', 'lobby/' + gameId, { guestId: this.clientId, updatedAt: now, status: 'playing' }),
      ]);
      return { id: gameId, role: 'guest', name: meta.name, saved, state: game.state || null };
    },

    async setGuestName(gameId, name) {
      await rtdb('PATCH', 'games/' + safeId(gameId) + '/meta', { guestName: String(name || '').slice(0, 16) });
    },

    // Host: publish the guest's view, heartbeat, and optionally the full save.
    async pushHost(gameId, view, status, saved, ack) {
      const now = Date.now();
      const patch = { state: view, 'meta/hostSeen': now, 'meta/status': status, 'meta/ack': ack | 0 };
      if (saved) patch.saved = JSON.stringify(saved);
      const lp = { hostSeen: now, updatedAt: now, status };
      await Promise.all([rtdb('PATCH', 'games/' + safeId(gameId), patch), rtdb('PATCH', 'lobby/' + gameId, lp)]);
    },

    async hostBeat(gameId) {
      const now = Date.now();
      await Promise.all([
        rtdb('PATCH', 'games/' + safeId(gameId) + '/meta', { hostSeen: now }),
        rtdb('PATCH', 'lobby/' + gameId, { hostSeen: now }),
      ]);
    },

    async hostRead(gameId) {
      const [orders, meta] = await Promise.all([rtdb('GET', 'games/' + safeId(gameId) + '/guestOrders'), rtdb('GET', 'games/' + gameId + '/meta')]);
      return { orders, meta };
    },

    async guestPoll(gameId) {
      const now = Date.now();
      const [state, meta] = await Promise.all([rtdb('GET', 'games/' + safeId(gameId) + '/state'), rtdb('GET', 'games/' + gameId + '/meta')]);
      rtdb('PATCH', 'games/' + gameId + '/meta', { guestSeen: now }).catch(() => { });
      return { state, meta };
    },

    // Guest: keep the last few orders so a dropped write never loses one; the host applies each seq once.
    async sendGuestOrders(gameId, seq, q) {
      await rtdb('PUT', 'games/' + safeId(gameId) + '/guestOrders', { seq, q: q.slice(-14), at: Date.now() });
    },

    async saveGame(gameId, saved, ack) {
      const now = Date.now();
      await Promise.all([
        rtdb('PATCH', 'games/' + safeId(gameId), { saved: JSON.stringify(saved), 'meta/status': 'saved', 'meta/ack': ack | 0 }),
        rtdb('PATCH', 'lobby/' + gameId, { status: 'saved', updatedAt: now }),
      ]);
    },

    async markDone(gameId) {
      await Promise.all([
        rtdb('PATCH', 'games/' + safeId(gameId) + '/meta', { status: 'done' }),
        rtdb('PATCH', 'lobby/' + gameId, { status: 'done', updatedAt: Date.now() }),
      ]);
    },

    async deleteGame(gameId) {
      await Promise.all([rtdb('DELETE', 'lobby/' + safeId(gameId)), rtdb('DELETE', 'games/' + gameId)]);
    },
  };
})();
