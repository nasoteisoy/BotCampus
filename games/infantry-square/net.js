// Infantry Square r3 — Firebase RTDB Multiplayer (chummy-games / infantrySquare)
// Follows Chumi's standard: public game list (no room numbers), optional password, saveable & resumable.

const DEFAULT_DB = 'https://chummy-games-default-rtdb.firebaseio.com';
const BRANCH = 'infantrySquare';

function getDbBase() {
  try {
    const u = new URL(window.location.href);
    const override = u.searchParams.get('fb');
    if (override && /^https?:\/\//.test(override)) return override.replace(/\/$/, '');
  } catch (_) {}
  return DEFAULT_DB;
}

export function getClientId() {
  try {
    let id = localStorage.getItem('isq_client_id');
    if (!id) {
      id = 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      localStorage.setItem('isq_client_id', id);
    }
    return id;
  } catch (_) {
    return 'p_' + Math.random().toString(36).slice(2, 10);
  }
}

function hashPassword(pw) {
  if (!pw) return '';
  let h = 2166136261 >>> 0;
  for (let i = 0; i < pw.length; i++) {
    h ^= pw.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return 'h' + h.toString(16);
}

async function rtdb(method, path, body) {
  const url = getDbBase() + '/' + BRANCH + '/' + path + '.json';
  const opts = { method, headers: {} };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(url, opts);
  if (!res.ok) throw new Error('RTDB ' + method + ' ' + path + ' failed: ' + res.status);
  return res.json();
}

export const Net = {
  dbBase: getDbBase,
  clientId: getClientId(),

  async listGames() {
    const data = await rtdb('GET', 'lobby');
    if (!data || typeof data !== 'object') return [];
    const now = Date.now();
    const list = [];
    for (const [id, g] of Object.entries(data)) {
      if (!g || typeof g !== 'object') continue;
      // Hide abandoned games older than 24h unless saved
      if (g.status !== 'saved' && now - (g.updatedAt || g.createdAt || 0) > 86400000) continue;
      list.push({ id, ...g });
    }
    list.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    return list;
  },

  async createGame({ name, password = '', initialFull }) {
    const id = 'g_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    const now = Date.now();
    const pwHash = hashPassword(password.trim());
    const cleanName = (name || 'Battle').trim().slice(0, 28) || 'Battle';
    const lobbyEntry = {
      name: cleanName,
      hasPassword: !!pwHash,
      status: 'open', // open | playing | saved | done
      hostId: this.clientId,
      guestId: '',
      createdAt: now,
      updatedAt: now,
    };
    const gameDoc = {
      meta: {
        name: cleanName,
        pwHash,
        hostId: this.clientId,
        guestId: '',
        hostSeen: now,
        guestSeen: 0,
        status: 'open',
      },
      saved: initialFull || null,
      state: null,
      guestOrder: { seq: 0, order: null },
    };
    await Promise.all([
      rtdb('PUT', 'games/' + id, gameDoc),
      rtdb('PUT', 'lobby/' + id, lobbyEntry),
    ]);
    return { id, role: 'host', team: 0, name: cleanName };
  },

  async joinGame(gameId, password = '') {
    const game = await rtdb('GET', 'games/' + gameId);
    if (!game || !game.meta) throw new Error('Game not found');
    const meta = game.meta;
    if (meta.pwHash && meta.pwHash !== hashPassword(password.trim())) {
      throw new Error('Wrong password');
    }
    const now = Date.now();
    // Rejoin as host if same clientId
    if (meta.hostId === this.clientId) {
      await Promise.all([
        rtdb('PATCH', 'games/' + gameId + '/meta', { hostSeen: now, status: meta.guestId ? 'playing' : 'open' }),
        rtdb('PATCH', 'lobby/' + gameId, { updatedAt: now, status: meta.guestId ? 'playing' : 'open' }),
      ]);
      return { id: gameId, role: 'host', team: 0, name: meta.name, saved: game.saved, state: game.state };
    }
    // Join or rejoin as guest
    if (meta.guestId && meta.guestId !== this.clientId && now - (meta.guestSeen || 0) < 25000) {
      throw new Error('Game is full');
    }
    await Promise.all([
      rtdb('PATCH', 'games/' + gameId + '/meta', { guestId: this.clientId, guestSeen: now, status: 'playing' }),
      rtdb('PATCH', 'lobby/' + gameId, { guestId: this.clientId, updatedAt: now, status: 'playing' }),
    ]);
    return { id: gameId, role: 'guest', team: 1, name: meta.name, saved: game.saved, state: game.state };
  },

  async pushHostState(gameId, compactSnap, status = 'playing') {
    const now = Date.now();
    await rtdb('PATCH', 'games/' + gameId, {
      state: compactSnap,
      'meta/hostSeen': now,
      'meta/status': status,
    });
  },

  async readGuestOrder(gameId) {
    return rtdb('GET', 'games/' + gameId + '/guestOrder');
  },

  async readMeta(gameId) {
    return rtdb('GET', 'games/' + gameId + '/meta');
  },

  async pollForGuest(gameId) {
    const now = Date.now();
    const [state, meta] = await Promise.all([
      rtdb('GET', 'games/' + gameId + '/state'),
      rtdb('GET', 'games/' + gameId + '/meta'),
    ]);
    // Fire-and-forget heartbeat update
    rtdb('PATCH', 'games/' + gameId + '/meta', { guestSeen: now }).catch(() => {});
    return { state, meta };
  },

  async sendGuestOrder(gameId, seq, order) {
    await rtdb('PUT', 'games/' + gameId + '/guestOrder', { seq, order, at: Date.now() });
  },

  async saveGame(gameId, fullSnap) {
    const now = Date.now();
    await Promise.all([
      rtdb('PATCH', 'games/' + gameId, { saved: fullSnap, 'meta/status': 'saved' }),
      rtdb('PATCH', 'lobby/' + gameId, { status: 'saved', updatedAt: now }),
    ]);
  },

  async deleteGame(gameId) {
    await Promise.all([
      rtdb('DELETE', 'lobby/' + gameId),
      rtdb('DELETE', 'games/' + gameId),
    ]);
  },
};
