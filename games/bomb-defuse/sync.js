// Firebase REST sync client + localStorage save manager for Blind Wire
// Connects to https://chummy-games-default-rtdb.firebaseio.com/bombDefuse/
// Gracefully falls back to offline/local mode if server rules aren't enabled yet.
(function () {
  const FB_BASE = "https://chummy-games-default-rtdb.firebaseio.com/bombDefuse";
  const SAVE_KEY = "blind_wire_save_v1";
  const PLAYER_ID_KEY = "blind_wire_pid_v1";

  let playerId = localStorage.getItem(PLAYER_ID_KEY);
  if (!playerId) {
    playerId = "p_" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem(PLAYER_ID_KEY, playerId);
  }

  let onlineAvailable = false;
  let onlineNote = "Checking online lobby…";
  let activeGameId = null;
  let pollTimer = null;

  async function fbReq(path, method = "GET", body = null) {
    const url = FB_BASE + path + ".json";
    const opts = { method, headers: {} };
    if (body !== null) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(url, opts);
    if (res.status === 401 || res.status === 403) {
      onlineAvailable = false;
      onlineNote = "Online sync waiting for Firebase rule approval (bombDefuse). Single Play & Local Role-Switch work 100% now!";
      return { ok: false, denied: true, data: null };
    }
    if (!res.ok) {
      onlineAvailable = false;
      onlineNote = "Online lobby temporarily unreachable — Single Play works 100% offline.";
      return { ok: false, denied: false, data: null };
    }
    onlineAvailable = true;
    onlineNote = "Online lobby live";
    const data = await res.json();
    return { ok: true, denied: false, data };
  }

  const BlindSync = {
    playerId,
    isOnlineAvailable() { return onlineAvailable; },
    getOnlineNote() { return onlineNote; },
    getActiveGameId() { return activeGameId; },

    loadLocalSave() {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        return raw ? JSON.parse(raw) : { highestCleared: 0, savedGame: null };
      } catch (_) {
        return { highestCleared: 0, savedGame: null };
      }
    },
    saveLocalProgress(gameState, highestCleared) {
      try {
        const prev = this.loadLocalSave();
        const next = {
          highestCleared: Math.max(prev.highestCleared || 0, highestCleared || 0),
          savedGame: gameState || prev.savedGame,
          updatedAt: Date.now(),
        };
        localStorage.setItem(SAVE_KEY, JSON.stringify(next));
      } catch (_) {}
    },

    async listPublicGames() {
      try {
        const r = await fbReq("/games", "GET");
        if (!r.ok) return { ok: false, games: [], note: onlineNote };
        const raw = r.data || {};
        const now = Date.now();
        const list = Object.entries(raw)
          .map(([id, g]) => ({ id, ...g }))
          .filter((g) => g && g.name && (!g.updatedAt || now - g.updatedAt < 6 * 3600 * 1000))
          .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        return { ok: true, games: list, note: onlineNote };
      } catch (_) {
        onlineAvailable = false;
        onlineNote = "Offline mode — Single Play & Local Role-Switch work 100% now.";
        return { ok: false, games: [], note: onlineNote };
      }
    },

    async hostPublicGame({ name, password, role, initialState }) {
      const id = "g_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
      const payload = {
        name: (name || "Vault Alpha").trim().slice(0, 24),
        hasPassword: Boolean(password && password.trim()),
        password: (password || "").trim(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        seats: {
          defuser: role === "defuser" ? playerId : null,
          spotter: role === "spotter" ? playerId : null,
          expert: role === "expert" ? playerId : null,
        },
        state: initialState,
      };
      const r = await fbReq("/games/" + id, "PUT", payload);
      if (!r.ok) return { ok: false, note: onlineNote };
      activeGameId = id;
      return { ok: true, gameId: id, game: payload };
    },

    async joinPublicGame(gameId, role) {
      const r = await fbReq("/games/" + gameId, "GET");
      if (!r.ok || !r.data) return { ok: false, note: onlineNote };
      const game = r.data;
      game.seats = game.seats || {};
      if (game.seats[role] && game.seats[role] !== playerId) {
        return { ok: false, note: "That role seat is already taken." };
      }
      game.seats[role] = playerId;
      game.updatedAt = Date.now();
      const upd = await fbReq("/games/" + gameId + "/seats/" + role, "PUT", playerId);
      if (!upd.ok) return { ok: false, note: onlineNote };
      activeGameId = gameId;
      return { ok: true, game };
    },

    async pushGameState(state) {
      if (!activeGameId || !onlineAvailable) return;
      try {
        await fbReq("/games/" + activeGameId + "/state", "PUT", state);
        await fbReq("/games/" + activeGameId + "/updatedAt", "PUT", Date.now());
      } catch (_) {}
    },

    startPolling(onRemoteState) {
      this.stopPolling();
      if (!activeGameId) return;
      pollTimer = setInterval(async () => {
        if (!activeGameId) return;
        try {
          const r = await fbReq("/games/" + activeGameId + "/state", "GET");
          if (r.ok && r.data && onRemoteState) {
            onRemoteState(r.data);
          }
        } catch (_) {}
      }, 1500);
    },

    stopPolling() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    },

    leaveOnlineGame() {
      this.stopPolling();
      activeGameId = null;
    },
  };

  window.BlindSync = BlindSync;
})();
