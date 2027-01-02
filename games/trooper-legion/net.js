// Trooper Legion r1: Firebase RTDB multiplayer (chummy-games / trooperLegion).
// Public open-battles list (no room codes), optional password, hidden army build, saveable & resumable.
const DB = 'https://chummy-games-default-rtdb.firebaseio.com';
const BRANCH = 'trooperLegion';
const ID_OK = /^[A-Za-z0-9_-]{6,40}$/;

function makeClientId() {
  try {
    let id = localStorage.getItem('tl_client_id');
    if (!id) {
      id = 'p_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      localStorage.setItem('tl_client_id', id);
    }
    return id;
  } catch {
    return 'p_' + Math.random().toString(36).slice(2, 10);
  }
}

function hashPassword(pw) {
  pw = String(pw || '').trim();
  if (!pw) return '';
  let h = 2166136261 >>> 0;
  for (let i = 0; i < pw.length; i++) {
    h ^= pw.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return 'h' + h.toString(16);
}

async function rtdb(method, path, body) {
  const opts = { method, headers: {}, cache: 'no-store' };
  if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(DB + '/' + BRANCH + '/' + path + '.json', opts);
  if (!res.ok) throw new Error('Network ' + res.status);
  return res.json();
}

const safeId = id => {
  if (!ID_OK.test(String(id))) throw new Error('Battle not found');
  return id;
};

export const FBNet = {
  clientId: makeClientId(),

  async listGames() {
    const data = await rtdb('GET', 'lobby');
    if (!data || typeof data !== 'object') return [];
    const now = Date.now(), list = [];
    for (const [id, g] of Object.entries(data)) {
      if (!g || typeof g !== 'object' || !ID_OK.test(id)) continue;
      if (g.status === 'done') continue;
      if (g.status === 'open' && now - (g.hostSeen || g.updatedAt || 0) > 120000) continue;
      if (g.status !== 'saved' && now - (g.updatedAt || g.createdAt || 0) > 86400000) continue;
      list.push(Object.assign({ id }, g));
    }
    list.sort((a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
    return list;
  },

  async createGame({ name, password = '', hostFaction = 'legion' }) {
    const id = 'g_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
    const now = Date.now(), pwHash = hashPassword(password);
    const cleanName = String(name || 'Mesa Battle').trim().slice(0, 28) || 'Mesa Battle';
    const lobbyEntry = {
      name: cleanName,
      hasPassword: !!pwHash,
      status: 'open',
      hostFaction,
      hostId: this.clientId,
      guestId: '',
      createdAt: now,
      updatedAt: now,
      hostSeen: now,
    };
    const gameDoc = {
      meta: {
        name: cleanName,
        pwHash,
        hostFaction,
        hostId: this.clientId,
        guestId: '',
        hostSeen: now,
        guestSeen: 0,
        status: 'open',
        phase: 'build',
        ack: 0,
      },
      hostReady: false,
      guestReady: false,
      hostArmy: null,
      guestArmy: null,
      state: null,
      saved: null,
      guestOrders: null,
    };
    await Promise.all([
      rtdb('PUT', 'games/' + id, gameDoc),
      rtdb('PUT', 'lobby/' + id, lobbyEntry),
    ]);
    return { id, role: 'host', name: cleanName, hostFaction };
  },

  async joinGame(gameId, password = '') {
    safeId(gameId);
    const game = await rtdb('GET', 'games/' + gameId);
    if (!game || !game.meta) throw new Error('That battle has closed.');
    const meta = game.meta, now = Date.now();
    if (meta.status === 'done') throw new Error('That battle is over.');
    if (meta.pwHash && meta.pwHash !== hashPassword(password)) throw new Error('Wrong password');
    let saved = null;
    try { saved = game.saved ? JSON.parse(game.saved) : null; } catch {}
    if (meta.hostId === this.clientId) {
      const st = meta.guestId ? 'playing' : 'open';
      await Promise.all([
        rtdb('PATCH', 'games/' + gameId + '/meta', { hostSeen: now, status: st }),
        rtdb('PATCH', 'lobby/' + gameId, { updatedAt: now, hostSeen: now, status: st }),
      ]);
      return {
        id: gameId,
        role: 'host',
        name: meta.name,
        hostFaction: meta.hostFaction || 'legion',
        phase: meta.phase || 'build',
        saved,
        state: game.state || null,
        guestId: meta.guestId || '',
        ack: +meta.ack || 0,
      };
    }
    if (meta.guestId && meta.guestId !== this.clientId && now - (meta.guestSeen || 0) < 25000) {
      throw new Error('That battle is full.');
    }
    await Promise.all([
      rtdb('PATCH', 'games/' + gameId + '/meta', { guestId: this.clientId, guestSeen: now, status: 'playing' }),
      rtdb('PATCH', 'lobby/' + gameId, { guestId: this.clientId, updatedAt: now, status: 'playing' }),
    ]);
    return {
      id: gameId,
      role: 'guest',
      name: meta.name,
      hostFaction: meta.hostFaction || 'legion',
      phase: meta.phase || 'build',
      saved,
      state: game.state || null,
    };
  },

  async submitArmy(gameId, role, roster) {
    safeId(gameId);
    const now = Date.now();
    const patch = role === 'host'
      ? { hostArmy: roster, hostReady: true, 'meta/hostSeen': now }
      : { guestArmy: roster, guestReady: true, 'meta/guestSeen': now };
    await rtdb('PATCH', 'games/' + gameId, patch);
  },

  async pollBuild(gameId, role) {
    safeId(gameId);
    const now = Date.now();
    const g = await rtdb('GET', 'games/' + gameId);
    if (role === 'host') {
      rtdb('PATCH', 'games/' + gameId + '/meta', { hostSeen: now }).catch(() => {});
      rtdb('PATCH', 'lobby/' + gameId, { hostSeen: now }).catch(() => {});
    } else {
      rtdb('PATCH', 'games/' + gameId + '/meta', { guestSeen: now }).catch(() => {});
    }
    return g;
  },

  async pushHostState(gameId, stateObj, status = 'playing', ack = 0, phase = 'battle') {
    safeId(gameId);
    const now = Date.now();
    const serialized = JSON.stringify(stateObj);
    const patch = {
      state: stateObj,
      saved: serialized,
      'meta/hostSeen': now,
      'meta/status': status,
      'meta/phase': phase,
      'meta/ack': ack | 0,
    };
    const lp = { hostSeen: now, updatedAt: now, status };
    await Promise.all([
      rtdb('PATCH', 'games/' + gameId, patch),
      rtdb('PATCH', 'lobby/' + gameId, lp),
    ]);
  },

  async hostPoll(gameId) {
    safeId(gameId);
    const now = Date.now();
    const [orders, meta] = await Promise.all([
      rtdb('GET', 'games/' + gameId + '/guestOrders'),
      rtdb('GET', 'games/' + gameId + '/meta'),
    ]);
    rtdb('PATCH', 'games/' + gameId + '/meta', { hostSeen: now }).catch(() => {});
    rtdb('PATCH', 'lobby/' + gameId, { hostSeen: now }).catch(() => {});
    return { orders, meta };
  },

  async guestPoll(gameId) {
    safeId(gameId);
    const now = Date.now();
    const [state, meta] = await Promise.all([
      rtdb('GET', 'games/' + gameId + '/state'),
      rtdb('GET', 'games/' + gameId + '/meta'),
    ]);
    rtdb('PATCH', 'games/' + gameId + '/meta', { guestSeen: now }).catch(() => {});
    return { state, meta };
  },

  async sendGuestOrder(gameId, seq, queue) {
    safeId(gameId);
    await rtdb('PUT', 'games/' + gameId + '/guestOrders', { seq, q: queue.slice(-12), at: Date.now() });
  },

  async saveGame(gameId, stateObj, ack = 0) {
    safeId(gameId);
    const now = Date.now();
    await Promise.all([
      rtdb('PATCH', 'games/' + gameId, {
        saved: JSON.stringify(stateObj),
        state: stateObj,
        'meta/status': 'saved',
        'meta/ack': ack | 0,
      }),
      rtdb('PATCH', 'lobby/' + gameId, { status: 'saved', updatedAt: now }),
    ]);
  },

  async markDone(gameId) {
    safeId(gameId);
    await Promise.all([
      rtdb('PATCH', 'games/' + gameId + '/meta', { status: 'done' }),
      rtdb('PATCH', 'lobby/' + gameId, { status: 'done', updatedAt: Date.now() }),
    ]);
  },

  async deleteGame(gameId) {
    safeId(gameId);
    await Promise.all([
      rtdb('DELETE', 'lobby/' + gameId),
      rtdb('DELETE', 'games/' + gameId),
    ]);
  },
};
