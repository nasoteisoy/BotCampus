// Builds one level (a whole haunted building) from a seed: outline, rooms, doors, walls, furniture, lamps,
// containment pads, sleeping creatures, the van bay, colliders and a walk grid. Pure data, so host and guests match exactly.
import { makeRng, hashSeed } from './rng.js?v=10';
import { T, GHOSTS, LEVEL_THEMES, THEME_ORDER, padsFor, quotaCurve } from './config.js?v=10';
import { FURNITURE, THEMES } from './furniture.js?v=10';


// Level shapes grow over a run; every level is a different building (shape, size, theme, palette).
export function gridSizeFor(n) {
  if (n <= 1) return [3, 3];
  if (n <= 3) return [4, 3];
  if (n <= 5) return [4, 4];
  if (n <= 7) return [5, 4];
  return [5, 5];
}

// warm, grimy, low-key version of a furniture colour: pull toward the theme's dark umber and darken
function grime(c, tint, k = 0.45, dim = 0.62) {
  const r = ((c >> 16) & 255) * (1 - k) + ((tint >> 16) & 255) * k, g = ((c >> 8) & 255) * (1 - k) + ((tint >> 8) & 255) * k, b = (c & 255) * (1 - k) + (tint & 255) * k;
  return ((Math.round(r * dim) << 16) | (Math.round(g * dim) << 8) | Math.round(b * dim)) >>> 0;
}

export function buildFloor({ runSeed, n, players = 1, tower = 0 }) {
  const seed = hashSeed(runSeed, 'level', n);
  const r = makeRng(seed);
  const themeKey = THEME_ORDER[(hashSeed(runSeed, 'theme') + n - 1) % THEME_ORDER.length];
  const TH = LEVEL_THEMES[themeKey];
  const S = [7.5, 8, 8.5, 9][r.int(0, 3)], H = T.wallH, WT = T.wallT;
  const [cols, rows] = gridSizeFor(n);
  const boxes = [], solids = [], glows = [], lamps = [];
  const box = (x, y, z, sx, sy, sz, c, solid = false, top = 0) => {
    boxes.push({ x, y, z, sx, sy, sz, c });
    if (solid) solids.push({ minx: x - sx / 2, maxx: x + sx / 2, miny: y - sy / 2, maxy: y + sy / 2, minz: z - sz / 2, maxz: z + sz / 2, top });
  };
  const id = (c, rr) => rr * cols + c;

  // ---- shape: a random crawl from the van room so each building has its own outline (some grid cells stay empty)
  const startC = r.int(0, cols - 1), startR = rows - 1, startId = id(startC, startR);
  const want = Math.max(5, Math.round(cols * rows * r.range(0.68, 0.85)));
  const cells = new Set([startId]);
  let guard = 0;
  while (cells.size < want && guard++ < 2000) {
    const from = r.pick([...cells]), c = from % cols, rr = Math.floor(from / cols);
    const [x, y] = r.pick([[c + 1, rr], [c - 1, rr], [c, rr + 1], [c, rr - 1]]);
    if (x >= 0 && y >= 0 && x < cols && y < rows) cells.add(id(x, y));
  }
  const has = (c, rr) => c >= 0 && rr >= 0 && c < cols && rr < rows && cells.has(id(c, rr));
  // doors: spanning tree over existing rooms plus a few loops
  const links = new Set();
  const key = (a, b) => (a < b ? a + '-' + b : b + '-' + a);
  const seen = new Set([startId]), stack = [startId];
  while (stack.length) {
    const cur = stack[stack.length - 1], c = cur % cols, rr = Math.floor(cur / cols);
    const nb = [[c + 1, rr], [c - 1, rr], [c, rr + 1], [c, rr - 1]].filter(([x, y]) => has(x, y) && !seen.has(id(x, y)));
    if (!nb.length) { stack.pop(); continue; }
    const [x, y] = r.pick(nb);
    links.add(key(cur, id(x, y))); seen.add(id(x, y)); stack.push(id(x, y));
  }
  for (const k of cells) { const c = k % cols, rr = Math.floor(k / cols); if (has(c + 1, rr) && r.chance(0.25)) links.add(key(k, id(c + 1, rr))); if (has(c, rr + 1) && r.chance(0.25)) links.add(key(k, id(c, rr + 1))); }
  const linked = (a, b) => links.has(key(a, b));

  // ---- van bay: a garage bay south of the start room. Safe: creatures never come in.
  const cabW = 5.4, cabD = 6.0;
  const cabX = startC * S + S / 2, cabZ0 = rows * S;
  const vanZ0 = cabZ0 + cabD - 2.6; // the van fills the back of the bay
  const elevator = { minx: cabX - cabW / 2 + 0.1, maxx: cabX + cabW / 2 - 0.1, minz: cabZ0 - 0.3, maxz: vanZ0 - 0.05, x: cabX, z: (cabZ0 + vanZ0) / 2 };

  // ---- rooms, floors, ceiling
  const roomThemes = Object.keys(THEMES).filter((t) => t !== 'lounge');
  const rooms = [];
  for (const k of [...cells].sort((a, b) => a - b)) {
    const c = k % cols, rr = Math.floor(k / cols);
    rooms.push({ id: k, c, r: rr, x0: c * S, z0: rr * S, theme: k === startId ? 'lounge' : r.pick(roomThemes), start: k === startId });
    box(c * S + S / 2, -0.1, rr * S + S / 2, S, 0.2, S, (c + rr) % 2 ? TH.floorA : TH.floorB);
    box(c * S + S / 2, H + 0.1, rr * S + S / 2, S, 0.2, S, TH.ceiling);
    // checker tiles in some rooms (old building feel)
    if (k !== startId && r.chance(0.35)) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) box(c * S + (i + 0.5) * S / 4, 0.005, rr * S + (j + 0.5) * S / 4, S / 4, 0.01, S / 4, grime(TH.floorA, 0xd8c8a0, 0.35, 0.95));
  }
  const worldW = cols * S, worldD = rows * S;

  // ---- walls between existing and missing rooms, door gaps where linked
  const wallSeg = (x0, z0, x1, z1) => {
    const horiz = z0 === z1, len = horiz ? x1 - x0 : z1 - z0;
    if (len <= 0.01) return;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    if (horiz) { box(cx, H / 2, cz, len, H, WT, TH.wall, true); box(cx, 0.45, cz, len, 0.9, WT + 0.06, TH.wainscot); box(cx, 0.06, cz, len, 0.12, WT + 0.1, TH.trim); box(cx, H - 0.08, cz, len, 0.16, WT + 0.08, TH.trim); }
    else { box(cx, H / 2, cz, WT, H, len, TH.wall, true); box(cx, 0.45, cz, WT + 0.06, 0.9, len, TH.wainscot); box(cx, 0.06, cz, WT + 0.1, 0.12, len, TH.trim); box(cx, H - 0.08, cz, WT + 0.08, 0.16, len, TH.trim); }
  };
  const wallWithGap = (x0, z0, x1, z1, gap) => {
    const horiz = z0 === z1;
    if (!gap) { wallSeg(x0, z0, x1, z1); return; }
    const mid = horiz ? (x0 + x1) / 2 : (z0 + z1) / 2, a = mid - gap / 2, b = mid + gap / 2;
    if (horiz) { wallSeg(x0, z0, a, z0); wallSeg(b, z0, x1, z0); box(mid, (T.doorH + H) / 2, z0, gap, H - T.doorH, WT, TH.wall);
      box(a, T.doorH / 2, z0, 0.16, T.doorH, WT + 0.12, TH.trim); box(b, T.doorH / 2, z0, 0.16, T.doorH, WT + 0.12, TH.trim); box(mid, T.doorH, z0, gap + 0.3, 0.16, WT + 0.12, TH.trim); }
    else { wallSeg(x0, z0, x0, a); wallSeg(x0, b, x0, z1); box(x0, (T.doorH + H) / 2, mid, WT, H - T.doorH, gap, TH.wall);
      box(x0, T.doorH / 2, a, WT + 0.12, T.doorH, 0.16, TH.trim); box(x0, T.doorH / 2, b, WT + 0.12, T.doorH, 0.16, TH.trim); box(x0, T.doorH, mid, WT + 0.12, 0.16, gap + 0.3, TH.trim); }
  };
  for (let rr = 0; rr <= rows; rr++) for (let c = 0; c < cols; c++) {
    const up = has(c, rr - 1), dn = has(c, rr);
    if (!up && !dn) continue;
    let gap = 0;
    if (up && dn && linked(id(c, rr - 1), id(c, rr))) gap = T.doorW;
    if (rr === rows && c === startC) gap = cabW;
    wallWithGap(c * S, rr * S, c * S + S, rr * S, gap);
  }
  for (let c = 0; c <= cols; c++) for (let rr = 0; rr < rows; rr++) {
    const lf = has(c - 1, rr), rt = has(c, rr);
    if (!lf && !rt) continue;
    wallWithGap(c * S, rr * S, c * S, rr * S + S, lf && rt && linked(id(c - 1, rr), id(c, rr)) ? T.doorW : 0);
  }

  // ---- the van bay and the van (our own boxy haul van: rust-red with a cream stripe)
  const bayC = 0x2a2420, bayWall = 0x3a3028;
  box(cabX, -0.08, cabZ0 + cabD / 2, cabW, 0.2, cabD, bayC);
  box(cabX, H + 0.1, cabZ0 + cabD / 2, cabW + 0.6, 0.2, cabD + 0.4, 0x15110e);
  box(cabX - cabW / 2 - WT / 2, H / 2, cabZ0 + cabD / 2, WT, H, cabD, bayWall, true);
  box(cabX + cabW / 2 + WT / 2, H / 2, cabZ0 + cabD / 2, WT, H, cabD, bayWall, true);
  box(cabX, H / 2, cabZ0 + cabD + WT / 2, cabW + WT * 2, H, WT, bayWall, true);
  for (let i = 0; i < 5; i++) box(cabX - cabW / 2 + 0.5 + i * (cabW - 1) / 4, 0.012, cabZ0 + 0.35, 0.5, 0.02, 0.22, 0xc9a227); // hazard stripes
  const van = 0x8a2a1c, vanDark = 0x3a1410, cream = 0xd8c8a0;
  box(cabX, 1.15, vanZ0 + 1.25, 2.6, 1.9, 2.5, van, true, 2.1);
  box(cabX, 1.35, vanZ0 + 0.02, 2.62, 0.18, 0.05, cream);
  box(cabX, 0.35, vanZ0 - 0.05, 2.7, 0.3, 0.12, vanDark); // bumper
  box(cabX - 0.62, 1.2, vanZ0 - 0.03, 1.15, 1.5, 0.04, vanDark); box(cabX + 0.62, 1.2, vanZ0 - 0.03, 1.15, 1.5, 0.04, vanDark); // rear doors
  box(cabX - 1.15, 0.28, vanZ0 + 0.5, 0.32, 0.56, 0.56, 0x141010); box(cabX + 1.15, 0.28, vanZ0 + 0.5, 0.32, 0.56, 0.56, 0x141010);
  glows.push({ x: cabX - 1.2, y: 1.6, z: vanZ0 - 0.06, c: 0xff3020 }, { x: cabX + 1.2, y: 1.6, z: vanZ0 - 0.06, c: 0xff3020 });
  lamps.push({ x: cabX, y: H - 0.25, z: cabZ0 + 1.6, c: 0xffc070, i: 4, d: 8, flick: 0, bay: true });

  // ---- furniture (darkened toward the theme)
  const occupied = [];
  const opens = [];
  let oid = 0;
  const free = (minx, maxx, minz, maxz) => occupied.every((o) => maxx < o.minx || minx > o.maxx || maxz < o.minz || minz > o.maxz);
  const place = (room, name, side, u) => {
    const f = FURNITURE[name](r);
    const rot = { N: 0, S: 2, W: 1, E: 3 }[side] || 0;
    const fw = rot % 2 ? f.d : f.w, fd = rot % 2 ? f.w : f.d, m = 0.2;
    let cx, cz;
    if (side === 'N') { cx = u; cz = m + f.d / 2; } else if (side === 'S') { cx = u; cz = S - m - f.d / 2; }
    else if (side === 'W') { cx = m + f.d / 2; cz = u; } else if (side === 'E') { cx = S - m - f.d / 2; cz = u; } else { cx = S / 2; cz = S / 2; }
    const wx = room.x0 + cx, wz = room.z0 + cz;
    if (!free(wx - fw / 2 - 0.1, wx + fw / 2 + 0.1, wz - fd / 2 - 0.1, wz + fd / 2 + 0.1)) return false;
    occupied.push({ minx: wx - fw / 2, maxx: wx + fw / 2, minz: wz - fd / 2, maxz: wz + fd / 2 });
    const tf = (lx, lz) => [[lx, lz], [lz, -lx], [-lx, -lz], [-lz, lx]][rot];
    for (const [x, y, z, sx, sy, sz, col] of f.parts) { const [ox, oz] = tf(x, z); box(wx + ox, y, wz + oz, rot % 2 ? sz : sx, sy, rot % 2 ? sx : sz, grime(col, TH.wainscot)); }
    solids.push({ minx: wx - fw / 2, maxx: wx + fw / 2, miny: 0, maxy: f.h, minz: wz - fd / 2, maxz: wz + fd / 2, top: f.top || f.h });
    if (f.glow) { const [gx, gz] = tf(f.glow[0], f.glow[2]); glows.push({ x: wx + gx, y: f.glow[1], z: wz + gz }); if (r.chance(0.3)) lamps.push({ x: wx + gx, y: f.glow[1], z: wz + gz, c: TH.lamp, i: 1.4, d: 4, flick: r.chance(0.3) ? 1 : 0 }); }
    if (f.doors && f.doors.length) {
      opens.push({ id: oid++, kind: f.openable || name, x: wx, z: wz, y: 0, rot, w: f.w, d: f.d, h: f.h, doors: f.doors, room: room.id, start: !!room.start, dist: room.d ?? 0, hide: 'empty', bonus: 0, ghostKind: null });
    }
    return { wx, wz, fw, fd };
  };
  // room distance (in doors) from the van room, for pads and spawns
  const dist = new Map([[startId, 0]]), q = [startId];
  while (q.length) { const k = q.shift(), c = k % cols, rr = Math.floor(k / cols); for (const [x, y] of [[c + 1, rr], [c - 1, rr], [c, rr + 1], [c, rr - 1]]) if (has(x, y) && linked(k, id(x, y)) && !dist.has(id(x, y))) { dist.set(id(x, y), dist.get(k) + 1); q.push(id(x, y)); } }
  rooms.forEach((rm) => { rm.d = dist.get(rm.id) ?? 9; });
  // containment pads: spread out, far from the van
  const nPads = Math.min(padsFor(n), rooms.length - 1);
  const padRooms = [];
  const cand = rooms.filter((rm) => !rm.start);
  while (padRooms.length < nPads) {
    let best = null, bs = -1;
    for (const rm of cand) {
      if (padRooms.includes(rm)) continue;
      const spread = padRooms.length ? Math.min(...padRooms.map((p) => Math.abs(p.c - rm.c) + Math.abs(p.r - rm.r))) : 0;
      const sc = rm.d * 1.0 + spread * 1.5 + r.next() * 0.5;
      if (sc > bs) { bs = sc; best = rm; }
    }
    if (!best) break;
    padRooms.push(best);
  }
  const pads = padRooms.map((rm, i) => ({ id: i, x: rm.x0 + S / 2, z: rm.z0 + S / 2, room: rm.id }));
  for (const p of pads) {
    occupied.push({ minx: p.x - T.padSize / 2 - 0.5, maxx: p.x + T.padSize / 2 + 0.5, minz: p.z - T.padSize / 2 - 0.5, maxz: p.z + T.padSize / 2 + 1.2 });
    box(p.x, 0.04, p.z, T.padSize + 0.3, 0.08, T.padSize + 0.3, 0x2a2a28); // pad base (the glowing top is drawn by the view)
    box(p.x, 0.9, p.z + T.padSize / 2 + 0.45, 0.5, 1.8, 0.35, 0x3a3a36, true, 1.8); // console post with its monitor
    box(p.x, H - 0.35, p.z, T.padSize, 0.5, T.padSize, 0x262624); // vent housing in the ceiling
  }
  for (const room of rooms) {
    const th = THEMES[room.theme], c = room.c, rr = room.r;
    const doorOn = { N: has(c, rr - 1) && linked(room.id, id(c, rr - 1)), S: (has(c, rr + 1) && linked(room.id, id(c, rr + 1))) || room.start,
      W: has(c - 1, rr) && linked(room.id, id(c - 1, rr)), E: has(c + 1, rr) && linked(room.id, id(c + 1, rr)) };
    const isPad = pads.some((p) => p.room === room.id);
    if (th.rug && !room.start && !isPad) box(room.x0 + S / 2, 0.015, room.z0 + S / 2, S * 0.55, 0.03, S * 0.55, grime(th.rug, TH.rug, 0.5, 0.7));
    if (!room.start && !isPad) { const cp = r.pick(th.center); if (cp) place(room, cp, 'C', 0); }
    for (const side of r.shuffle(['N', 'S', 'W', 'E'])) {
      if (room.start && side === 'S') continue;
      if (!doorOn[side] && r.chance(0.8)) place(room, r.pick(th.mid), side, S / 2);
      for (const end of [0, 1]) {
        if (!r.chance(room.start ? 0.3 : 0.65)) continue;
        const name = r.pick(th.wall), f = FURNITURE[name](makeRng(1));
        place(room, name, side, end === 0 ? 0.35 + f.w / 2 : S - 0.35 - f.w / 2);
      }
    }
    // a ceiling lamp in most rooms; some flicker, some rooms stay pitch dark
    if (room.start || isPad || r.chance(0.4)) {
      const lx = room.x0 + S / 2 + (isPad ? 0 : r.range(-1, 1)), lz = room.z0 + S / 2 + (isPad ? 1.6 : r.range(-1, 1));
      box(lx, H - 0.05, lz, 0.5, 0.06, 0.5, 0x1a1612);
      glows.push({ x: lx, y: H - 0.14, z: lz });
      lamps.push({ x: lx, y: H - 0.3, z: lz, c: TH.lamp, i: room.start ? 2.4 : 2.2, d: S * 0.75, flick: !room.start && r.chance(0.45) ? 1 : 0 });
    }
  }

  // what's inside each closet/drawer: decided from the seed so every client agrees. no jumpscares in the van room.
  {
    const hr = makeRng(hashSeed(seed, 'opens', n));
    const far = hr.shuffle(opens.filter((o) => !o.start && o.dist >= 2));
    let left = Math.min(4, 1 + n);
    for (const o of far) {
      if (left > 0 && hr.chance(0.55)) {
        o.hide = 'ghost';
        o.ghostKind = hr.pick(n >= 3 ? ['wisp', 'puff', 'puff', 'imp'] : ['wisp', 'wisp', 'puff']);
        left--;
      } else if (hr.chance(0.35)) { o.hide = 'bonus'; o.bonus = hr.pick([10, 15, 15, 20, 25]); }
    }
    for (const o of opens) {
      if (o.hide !== 'empty' || o.start) continue;
      if (o.dist < 2 && hr.chance(0.4)) { o.hide = 'bonus'; o.bonus = hr.pick([10, 15]); }
    }
  }

  // ---- walk grid (0.5 m cells)
  const cell = 0.5;
  const gx = Math.ceil(worldW / cell), gz = Math.ceil((worldD + cabD) / cell);
  const walk = new Uint8Array(gx * gz);
  for (let j = 0; j < gz; j++) for (let i = 0; i < gx; i++) {
    const x = (i + 0.5) * cell, z = (j + 0.5) * cell;
    let ok = z < worldD ? has(Math.floor(x / S), Math.floor(z / S)) : (x > elevator.minx && x < elevator.maxx && z < vanZ0);
    if (ok) for (const s of solids) { if (s.miny < 1.2 && x > s.minx - 0.35 && x < s.maxx + 0.35 && z > s.minz - 0.35 && z < s.maxz + 0.35) { ok = false; break; } }
    walk[j * gx + i] = ok ? 1 : 0;
  }
  const grid = { cell, gx, gz, walk };
  const walkable = (x, z) => { const i = Math.floor(x / cell), j = Math.floor(z / cell); return i >= 0 && j >= 0 && i < gx && j < gz && walk[j * gx + i] === 1; };
  // hiding spots: close to walls and furniture, not in the open
  const hideSpot = (room) => {
    let best = null, bs = -1;
    for (let k = 0; k < 24; k++) {
      const x = room.x0 + r.range(0.9, S - 0.9), z = room.z0 + r.range(0.9, S - 0.9);
      if (!walkable(x, z)) continue;
      let near = 0;
      for (const [dx, dz] of [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) if (!walkable(x + dx, z + dz)) near++;
      const sc = near + r.next() * 0.5;
      if (sc > bs) { bs = sc; best = { x, z }; }
    }
    return best || { x: room.x0 + S / 2, z: room.z0 + S / 2 };
  };

  // ---- creatures: few, asleep, hidden, and far from the van. Danger kinds join as levels go on.
  const extra = Math.max(0, players - 2);
  const count = Math.min(16, 5 + n + extra);
  const far = rooms.filter((rm) => rm.d >= 2);
  const spawnRooms = far.length >= 2 ? far : rooms.filter((rm) => !rm.start);
  // harmless shy ones (flee) vs threats (hunt once awake). Threats grow in number and size each level.
  const shy = n >= 2 ? ['wisp', 'wisp', 'puff', 'puff'] : ['wisp', 'wisp', 'puff'];
  const threat = n <= 1 ? ['imp'] : n <= 2 ? ['imp', 'blob'] : n <= 4 ? ['imp', 'blob', 'brute', 'horn'] : ['blob', 'brute', 'horn', 'imp'];
  const nThreat = Math.min(count - 2, 1 + Math.floor((n - 1) / 1.5));
  const ghosts = [];
  let total = 0, gid = 0;
  const addGhost = (kind, room) => { const p = hideSpot(room); ghosts.push({ id: gid++, kind, x: p.x, z: p.z }); total += GHOSTS[kind].bounty; };
  for (let i = 0; i < count; i++) addGhost(i < nThreat ? r.pick(threat) : r.pick(shy), r.pick(spawnRooms));
  if (n >= 2 && r.chance(0.5)) addGhost('gold', r.pick(spawnRooms));
  // the last level of a run: the Night Manager sleeps in the farthest room
  const isFinal = tower > 0 && n >= tower;
  if (isFinal) { const farRoom = rooms.filter((rm) => !rm.start && !pads.some((p) => p.room === rm.id)).sort((a, b) => b.d - a.d)[0]; if (farRoom) { ghosts.push({ id: gid++, kind: 'boss', x: farRoom.x0 + S / 2, z: farRoom.z0 + S / 2 }); total += GHOSTS.boss.bounty; } }
  const quota = Math.max(60, Math.round((total * 0.7 * quotaCurve(n)) / 10) * 10);
  pads.forEach((p, i) => { p.need = Math.round(quota / pads.length / 5) * 5 + (i === 0 ? quota - Math.round(quota / pads.length / 5) * 5 * pads.length : 0); });

  // ---- spawn points inside the van bay, facing the building
  const spawns = [];
  for (let k = 0; k < 6; k++) {
    let x = cabX - 1.5 + (k % 3) * 1.5, z = cabZ0 + 1.2 + Math.floor(k / 3) * 1.3;
    for (let t = 0; t < 40 && !walkable(x, z); t++) { x = cabX + r.range(-2, 2); z = cabZ0 + r.range(0.5, 3); }
    spawns.push({ x, z, yaw: 0 });
  }

  return { seed, n, type: themeKey, theme: themeKey, themeName: TH.name, pal: TH, cols, rows, S, worldW, worldD, cells: [...cells],
    cab: { x: cabX, z0: cabZ0, w: cabW, d: cabD, vanZ0 }, boxes, solids, glows, lamps, rooms, elevator, grid,
    loot: [], ghosts, cages: [], denKinds: [], pads, spawns, quota, isFinal, bountyTotal: total, links: [...links], opens };
}

// ---- shared collision helpers
export function collideCircle(floor, x, z, rad, feetY = 0, headY = 1.7) {
  for (let pass = 0; pass < 2; pass++) {
    for (const s of floor.solids) {
      if (s.maxy <= feetY + 0.3 || s.miny >= headY) continue;
      const cx = Math.max(s.minx, Math.min(x, s.maxx)), cz = Math.max(s.minz, Math.min(z, s.maxz));
      const dx = x - cx, dz = z - cz, d2 = dx * dx + dz * dz;
      if (d2 < rad * rad) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2), push = rad - d; x += (dx / d) * push; z += (dz / d) * push; }
        else { // centre inside the box: push out along the smallest axis
          const l = x - s.minx, rr = s.maxx - x, b = z - s.minz, f = s.maxz - z, m = Math.min(l, rr, b, f);
          if (m === l) x = s.minx - rad; else if (m === rr) x = s.maxx + rad; else if (m === b) z = s.minz - rad; else z = s.maxz + rad;
        }
      }
    }
  }
  return [x, z];
}

// height of the highest surface under a point (for standing on furniture after a jump)
export function groundAt(floor, x, z, rad, feetY) {
  let g = 0;
  for (const s of floor.solids) {
    if (s.top <= g || s.top > feetY + 0.05) continue;
    if (x > s.minx - rad * 0.5 && x < s.maxx + rad * 0.5 && z > s.minz - rad * 0.5 && z < s.maxz + rad * 0.5) g = s.top;
  }
  return g;
}

// true when a straight line between two points at eye/ghost height crosses no wall
export function lineClear(floor, ax, az, bx, bz, y = 1.4) {
  for (const s of floor.solids) {
    if (s.maxy < y || s.miny > y) continue;
    if (s.maxy - s.miny < 2.0) continue; // only tall stuff (walls, wardrobes) blocks light
    let t0 = 0, t1 = 1;
    const dx = bx - ax, dz = bz - az;
    for (const [p, d, lo, hi] of [[ax, dx, s.minx, s.maxx], [az, dz, s.minz, s.maxz]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) { t0 = 2; break; } continue; }
      let ta = (lo - p) / d, tb = (hi - p) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) break;
    }
    if (t0 <= t1 && t0 < 1 && t1 > 0) return false;
  }
  return true;
}

export function inElevator(floor, x, z) {
  const e = floor.elevator;
  return x > e.minx && x < e.maxx && z > e.minz && z < e.maxz;
}

// Breadth-first distance field toward a goal cell; bots walk downhill on it.
export function flowField(floor, gxw, gzw) {
  const { gx, gz, walk, cell } = floor.grid;
  const dist = new Int16Array(gx * gz).fill(-1);
  let gi = Math.min(gx - 1, Math.max(0, Math.floor(gxw / cell))), gj = Math.min(gz - 1, Math.max(0, Math.floor(gzw / cell)));
  if (!walk[gj * gx + gi]) { // snap the goal to the nearest walkable cell
    let best = -1, bd = 1e9;
    for (let j = Math.max(0, gj - 4); j <= Math.min(gz - 1, gj + 4); j++) for (let i = Math.max(0, gi - 4); i <= Math.min(gx - 1, gi + 4); i++) {
      if (walk[j * gx + i]) { const d = (i - gi) ** 2 + (j - gj) ** 2; if (d < bd) { bd = d; best = j * gx + i; } }
    }
    if (best < 0) return dist;
    gi = best % gx; gj = Math.floor(best / gx);
  }
  const q = new Int32Array(gx * gz); let h = 0, t = 0;
  q[t++] = gj * gx + gi; dist[gj * gx + gi] = 0;
  while (h < t) {
    const k = q[h++], i = k % gx, j = (k - i) / gx, d = dist[k] + 1;
    if (i > 0 && walk[k - 1] && dist[k - 1] < 0) { dist[k - 1] = d; q[t++] = k - 1; }
    if (i < gx - 1 && walk[k + 1] && dist[k + 1] < 0) { dist[k + 1] = d; q[t++] = k + 1; }
    if (j > 0 && walk[k - gx] && dist[k - gx] < 0) { dist[k - gx] = d; q[t++] = k - gx; }
    if (j < gz - 1 && walk[k + gx] && dist[k + gx] < 0) { dist[k + gx] = d; q[t++] = k + gx; }
  }
  return dist;
}

// direction to walk from (x,z) following a flow field; null when unreachable

// world point just in front of an openable, and the outward face normal
export function openFront(o, extra = 0.7) {
  const [fx, fz] = [[0, 1], [1, 0], [0, -1], [-1, 0]][o.rot & 3];
  // d is the local front-to-back size; rot just aims that axis via fx,fz
  const depth = o.d / 2;
  return { x: o.x + fx * (depth + extra), z: o.z + fz * (depth + extra), y: Math.min(1.4, o.h * 0.55), fx, fz };
}

export function flowDir(floor, dist, x, z) {
  const { gx, gz, cell } = floor.grid;
  const i = Math.floor(x / cell), j = Math.floor(z / cell);
  if (i < 0 || j < 0 || i >= gx || j >= gz) return null;
  let best = dist[j * gx + i], bi = i, bj = j;
  if (best < 0) best = 1e9;
  for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
    const ni = i + di, nj = j + dj;
    if (ni < 0 || nj < 0 || ni >= gx || nj >= gz) continue;
    const d = dist[nj * gx + ni];
    if (d >= 0 && d < best) {
      if (di && dj && (dist[j * gx + ni] < 0 || dist[nj * gx + i] < 0)) continue; // no corner cutting
      best = d; bi = ni; bj = nj;
    }
  }
  if (bi === i && bj === j) return dist[j * gx + i] === 0 ? { x: 0, z: 0, at: true } : null;
  const tx = (bi + 0.5) * cell - x, tz = (bj + 0.5) * cell - z, l = Math.hypot(tx, tz) || 1;
  return { x: tx / l, z: tz / l, at: false };
}
