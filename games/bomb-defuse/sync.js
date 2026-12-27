// Firebase REST sync + localStorage multi-tab fallback for Blind Wire staging lobbies.
// Connects to https://chummy-games-default-rtdb.firebaseio.com/bombDefuse/
// When Firebase returns permission denied, rooms live in localStorage so tabs on this device can stage together.
(function () {
  const FB_BASE = "https://chummy-games-default-rtdb.firebaseio.com/bombDefuse";
  const SAVE_KEY = "blind_wire_save_v1";
  const PLAYER_ID_KEY = "blind_wire_pid_v1";
  const ROOMS_KEY = "blind_wire_rooms_v1";
  const FB_DENIED_KEY = "blind_wire_fb_denied_v1";

  // Per-tab identity so two tabs on one device are two players.
  let playerId = sessionStorage.getItem(PLAYER_ID_KEY);
  if (!playerId) {
    playerId = "p_" + Math.random().toString(36).slice(2, 10);
    sessionStorage.setItem(PLAYER_ID_KEY, playerId);
  }

  let onlineAvailable = false;
  // bombDefuse is still permission-denied, and a browser request to it logs a 401.
  // Stay on local staging until online sync is approved. Set blind_wire_fb_denied_v1 to "0" to use Firebase.
  let localMode = localStorage.getItem(FB_DENIED_KEY) !== "0";
  let onlineNote = localMode
    ? "Local staging is on until online sync is approved. Tabs on this device share the lobby."
    : "Checking online lobby…";
  let activeGameId = null;
  let pollTimer = null;
  let storageHandler = null;
  let usingLocalRoom = false;

  function markDenied() {
    localMode = true;
    onlineAvailable = false;
    localStorage.setItem(FB_DENIED_KEY, "1");
    onlineNote = "Local staging is on until online sync is approved. Tabs on this device share the lobby.";
  }

  async function fbReq(path, method = "GET", body = null) {
    if (localMode) return { ok: false, denied: true, data: null };
    const url = FB_BASE + path + ".json";
    const opts = { method, headers: {} };
    if (body !== null) {
      opts.headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(url, opts);
    if (res.status === 401 || res.status === 403) {
      markDenied();
      return { ok: false, denied: true, data: null };
    }
    if (!res.ok) {
      onlineAvailable = false;
      onlineNote = "Online lobby temporarily unreachable — local staging still works.";
      return { ok: false, denied: false, data: null };
    }
    onlineAvailable = true;
    localMode = false;
    onlineNote = "Online lobby live";
    const data = await res.json();
    return { ok: true, denied: false, data };
  }

  function readRooms() {
    try {
      return JSON.parse(localStorage.getItem(ROOMS_KEY) || "{}") || {};
    } catch (_) {
      return {};
    }
  }

  function writeRooms(rooms) {
    localStorage.setItem(ROOMS_KEY, JSON.stringify(rooms));
  }

  function nextPlayerName(players) {
    let max = 0;
    Object.values(players || {}).forEach((p) => {
      const m = /^Player (\d+)$/.exec((p && p.name) || "");
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return "Player " + (max + 1);
  }

  function playerCount(room) {
    return Object.keys((room && room.players) || {}).length;
  }

  const BlindSync = {
    playerId,
    isOnlineAvailable() { return onlineAvailable; },
    isLocalMode() { return localMode || usingLocalRoom; },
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

    listLocalGames() {
      const raw = readRooms();
      const now = Date.now();
      return Object.entries(raw)
        .map(([id, g]) => ({ id, ...g }))
        .filter((g) => g && g.name && (!g.updatedAt || now - g.updatedAt < 6 * 3600 * 1000))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    },

    async listPublicGames() {
      if (!localMode) {
        try {
          const r = await fbReq("/games", "GET");
          if (r.ok) {
            const raw = r.data || {};
            const now = Date.now();
            const list = Object.entries(raw)
              .map(([id, g]) => ({ id, ...g }))
              .filter((g) => g && g.name && (!g.updatedAt || now - g.updatedAt < 6 * 3600 * 1000))
              .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
            return { ok: true, local: false, games: list, note: onlineNote };
          }
        } catch (_) {
          onlineNote = "Offline mode — local staging still works on this device.";
        }
      }
      return { ok: true, local: true, games: this.listLocalGames(), note: onlineNote };
    },

    hostLocalGame({ name, password, role, initialState }) {
      const id = "local_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
      const players = {};
      players[playerId] = {
        name: "Player 1",
        role: role || "defuser",
        joinedAt: Date.now(),
      };
      const payload = {
        name: (name || "Vault Alpha").trim().slice(0, 24),
        hasPassword: Boolean(password && password.trim()),
        password: (password || "").trim(),
        createdAt: Date.now(),
        updatedAt: Date.now(),
        started: false,
        hostId: playerId,
        players,
        state: initialState,
        local: true,
      };
      const rooms = readRooms();
      rooms[id] = payload;
      writeRooms(rooms);
      activeGameId = id;
      usingLocalRoom = true;
      return { ok: true, gameId: id, game: payload, local: true };
    },

    async hostPublicGame({ name, password, role, initialState }) {
      if (!localMode) {
        const id = "g_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
        const players = {};
        players[playerId] = { name: "Player 1", role: role || "defuser", joinedAt: Date.now() };
        const payload = {
          name: (name || "Vault Alpha").trim().slice(0, 24),
          hasPassword: Boolean(password && password.trim()),
          password: (password || "").trim(),
          createdAt: Date.now(),
          updatedAt: Date.now(),
          started: false,
          hostId: playerId,
          players,
          state: initialState,
        };
        try {
          const r = await fbReq("/games/" + id, "PUT", payload);
          if (r.ok) {
            activeGameId = id;
            usingLocalRoom = false;
            return { ok: true, gameId: id, game: payload, local: false };
          }
        } catch (_) {}
      }
      return this.hostLocalGame({ name, password, role, initialState });
    },

    joinLocalGame(gameId, password) {
      const rooms = readRooms();
      const game = rooms[gameId];
      if (!game) return { ok: false, note: "That game is no longer open." };
      if (game.started) return { ok: false, note: "That mission already started." };
      if (game.hasPassword && (password || "") !== (game.password || "")) {
        return { ok: false, note: "Incorrect password" };
      }
      game.players = game.players || {};
      if (!game.players[playerId]) {
        if (playerCount(game) >= 3) return { ok: false, note: "That game already has 3 players." };
        game.players[playerId] = {
          name: nextPlayerName(game.players),
          role: "defuser",
          joinedAt: Date.now(),
        };
      }
      game.updatedAt = Date.now();
      rooms[gameId] = game;
      writeRooms(rooms);
      activeGameId = gameId;
      usingLocalRoom = true;
      return { ok: true, game, local: true };
    },

    async joinPublicGame(gameId, password) {
      if (String(gameId).startsWith("local_") || localMode || usingLocalRoom) {
        return this.joinLocalGame(gameId, password);
      }
      try {
        const r = await fbReq("/games/" + gameId, "GET");
        if (!r.ok || !r.data) {
          if (r.denied) return this.joinLocalGame(gameId, password);
          return { ok: false, note: onlineNote };
        }
        const game = r.data;
        if (game.started) return { ok: false, note: "That mission already started." };
        if (game.hasPassword && (password || "") !== (game.password || "")) {
          return { ok: false, note: "Incorrect password" };
        }
        game.players = game.players || {};
        if (!game.players[playerId]) {
          if (playerCount(game) >= 3) return { ok: false, note: "That game already has 3 players." };
          const entry = { name: nextPlayerName(game.players), role: "defuser", joinedAt: Date.now() };
          const upd = await fbReq("/games/" + gameId + "/players/" + playerId, "PUT", entry);
          if (!upd.ok) return { ok: false, note: onlineNote };
          game.players[playerId] = entry;
        }
        activeGameId = gameId;
        usingLocalRoom = false;
        return { ok: true, game, local: false };
      } catch (_) {
        return this.joinLocalGame(gameId, password);
      }
    },

    async getRoom() {
      if (!activeGameId) return null;
      if (usingLocalRoom || String(activeGameId).startsWith("local_")) {
        const rooms = readRooms();
        return rooms[activeGameId] || null;
      }
      try {
        const r = await fbReq("/games/" + activeGameId, "GET");
        if (r.ok) return r.data;
      } catch (_) {}
      return null;
    },

    async setMyRole(role) {
      if (!activeGameId) return null;
      if (usingLocalRoom || String(activeGameId).startsWith("local_")) {
        const rooms = readRooms();
        const game = rooms[activeGameId];
        if (!game || game.started) return game || null;
        game.players = game.players || {};
        if (!game.players[playerId]) return game;
        game.players[playerId].role = role;
        game.updatedAt = Date.now();
        rooms[activeGameId] = game;
        writeRooms(rooms);
        return game;
      }
      await fbReq("/games/" + activeGameId + "/players/" + playerId + "/role", "PUT", role);
      await fbReq("/games/" + activeGameId + "/updatedAt", "PUT", Date.now());
      return this.getRoom();
    },

    async startMission() {
      if (!activeGameId) return { ok: false };
      if (usingLocalRoom || String(activeGameId).startsWith("local_")) {
        const rooms = readRooms();
        const game = rooms[activeGameId];
        if (!game) return { ok: false };
        game.started = true;
        game.updatedAt = Date.now();
        rooms[activeGameId] = game;
        writeRooms(rooms);
        return { ok: true, game };
      }
      const r = await fbReq("/games/" + activeGameId + "/started", "PUT", true);
      return { ok: r.ok, game: await this.getRoom() };
    },

    async pushGameState(state) {
      if (!activeGameId) return;
      if (usingLocalRoom || String(activeGameId).startsWith("local_")) {
        const rooms = readRooms();
        const game = rooms[activeGameId];
        if (!game) return;
        game.state = state;
        game.updatedAt = Date.now();
        rooms[activeGameId] = game;
        writeRooms(rooms);
        return;
      }
      if (!onlineAvailable) return;
      try {
        await fbReq("/games/" + activeGameId + "/state", "PUT", state);
        await fbReq("/games/" + activeGameId + "/updatedAt", "PUT", Date.now());
      } catch (_) {}
    },

    startRoomPolling(onRoom) {
      this.stopPolling();
      if (!activeGameId) return;
      const tick = async () => {
        if (!activeGameId) return;
        const room = await this.getRoom();
        if (room && onRoom) onRoom(room);
      };
      pollTimer = setInterval(tick, 700);
      storageHandler = (e) => {
        if (!e || e.key === ROOMS_KEY) tick();
      };
      window.addEventListener("storage", storageHandler);
      tick();
    },

    stopPolling() {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (storageHandler) {
        window.removeEventListener("storage", storageHandler);
        storageHandler = null;
      }
    },

    leaveOnlineGame() {
      this.stopPolling();
      activeGameId = null;
      usingLocalRoom = false;
    },
  };

  window.BlindSync = BlindSync;
})();
