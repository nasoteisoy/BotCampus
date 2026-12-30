// Infantry Square r3 — Terrain, River, 3+ Routes, High Ground, Cover, Flags, Far-Behind Spawns & A* Pathfinding
import * as THREE from 'three';

export const MAP = {
  HALF_W: 68,
  HALF_L: 176,
  CELL: 2.0,
  FLAG_POS: [
    { x: 0, z: 64 },   // Team 0 (Blue) Flag
    { x: 0, z: -64 },  // Team 1 (Red) Flag
  ],
  FLAG_RADIUS: 8.5,
  // FAR, FAR BEHIND each allied flag: 100 units behind the flag (flag at |z|=64)
  SPAWN_Z: [164, -164],
  // Protected no-enemy zone is limited to the spawn pad area only
  SPAWN_PROTECT_Z: [154, -154], // Blue protected for z >= 154; Red protected for z <= -154
  RALLY_Z: [80, -80],
  BRIDGES: [
    { id: 'west',   x: -43, w: 10.5, isFord: false },
    { id: 'center', x: 0,   w: 13.0, isFord: false },
    { id: 'east',   x: 43,  w: 11.5, isFord: true  },
  ],
};

export function riverCenterZ(x) {
  return Math.sin(x * 0.045) * 4.2;
}

export function isOnBridge(x, z) {
  const rz = riverCenterZ(x);
  if (Math.abs(z - rz) > 9.0) return false;
  for (const b of MAP.BRIDGES) {
    if (Math.abs(x - b.x) <= b.w * 0.5) return true;
  }
  return false;
}

// Visible water band (water plane is 16 wide). Nothing may stand here except on a crossing.
export function isRiverWater(x, z) {
  const rz = riverCenterZ(x);
  if (Math.abs(z - rz) >= 7.6) return false;
  for (const b of MAP.BRIDGES) {
    if (Math.abs(x - b.x) <= b.w * 0.5 + 0.3) return false;
  }
  return true;
}

export function isDeepRiver(x, z) {
  return isRiverWater(x, z);
}

// If a point is in the river beside a crossing, push it sideways onto that crossing deck.
export function keepOutOfRiver(x, z, margin = 1.3) {
  if (!isRiverWater(x, z)) return { x, z, moved: false };
  let best = null, bd = Infinity;
  for (const b of MAP.BRIDGES) {
    const d = Math.abs(x - b.x);
    if (d < bd) { bd = d; best = b; }
  }
  const half = best.w * 0.5 - margin;
  return { x: Math.max(best.x - half, Math.min(best.x + half, x)), z, moved: true };
}

// Nearest crossing for a point in/near the river band (used to funnel squads onto decks)
export function nearestCrossing(x) {
  let best = MAP.BRIDGES[0];
  for (const b of MAP.BRIDGES) if (Math.abs(x - b.x) < Math.abs(x - best.x)) best = b;
  return best;
}

// Smooth tactical hills (high ground gives +20% range & +15% accuracy)
export const HILLS = [
  // Mid-map overlooks
  { x: -17, z:  19, r: 11.5, h: 2.8 },
  { x:  17, z: -19, r: 11.5, h: 2.8 },
  { x:  17, z:  19, r: 11.5, h: 2.8 },
  { x: -17, z: -19, r: 11.5, h: 2.8 },
  // West sniper ridges
  { x: -55, z:  16, r: 10.5, h: 3.3 },
  { x: -55, z: -16, r: 10.5, h: 3.3 },
  // East mesa crests
  { x:  55, z:  16, r: 10.5, h: 2.8 },
  { x:  55, z: -16, r: 10.5, h: 2.8 },
  // Base defense knolls
  { x: -21, z:  54, r: 11.0, h: 2.1 },
  { x:  21, z:  54, r: 11.0, h: 2.1 },
  { x: -21, z: -54, r: 11.0, h: 2.1 },
  { x:  21, z: -54, r: 11.0, h: 2.1 },
  // Light rolling ground on the rear stretch behind each flag
  { x: -20, z:  98, r: 12.0, h: 1.5 },
  { x:  22, z: 116, r: 12.0, h: 1.7 },
  { x: -18, z: 136, r: 11.0, h: 1.3 },
  { x:  20, z: -98, r: 12.0, h: 1.5 },
  { x: -22, z: -116, r: 12.0, h: 1.7 },
  { x:  18, z: -136, r: 11.0, h: 1.3 },
];

// Impassable cliffs / rock walls that divide lanes & block Line of Sight.
// Long ridges run along Z between the three crossings on BOTH banks, so the map reads as
// three distinct lanes (West x~-43, Center x~0, East x~+43). Each ridge has one cross-passage gap.
function ridge(x, z0, z1, rx, h) {
  const out = [];
  const step = 5.2;
  const n = Math.max(1, Math.round((z1 - z0) / step));
  for (let i = 0; i <= n; i++) {
    const z = z0 + ((z1 - z0) * i) / n;
    out.push({ x: x + Math.sin(z * 0.11 + x) * 0.8, z, rx, rz: 4.3, h: h + Math.sin(z * 0.23 + x) * 0.5, ridge: true });
  }
  return out;
}
export const CLIFFS = [
  // Lane dividers between West and Center, and Center and East, on the Blue (+Z) bank
  ...ridge(-22, 12, 27, 4.6, 5.6),   // cross-passage gap z ~27..43
  ...ridge(-22, 43, 58, 4.6, 5.4),
  ...ridge(22, 12, 24, 4.6, 5.6),    // cross-passage gap z ~24..40
  ...ridge(22, 40, 58, 4.6, 5.4),
  // Same dividers on the Red (-Z) bank (mirrored, passages offset)
  ...ridge(-22, -58, -43, 4.6, 5.4), // cross-passage gap z ~-43..-27
  ...ridge(-22, -27, -12, 4.6, 5.6),
  ...ridge(22, -58, -40, 4.6, 5.4),  // cross-passage gap z ~-40..-24
  ...ridge(22, -24, -12, 4.6, 5.6),
  // Outer canyon rim walls closing the west and east lanes from outside
  ...ridge(-64, 12, 56, 4.2, 6.0),
  ...ridge(-64, -56, -12, 4.2, 6.0),
  ...ridge(64, 12, 56, 4.2, 6.0),
  ...ridge(64, -56, -12, 4.2, 6.0),
  // Rear stretch behind each flag: light terrain framing the central road (road |x| < ~9 stays clear)
  { x: -30, z:  92, rx: 5.0, rz: 4.4, h: 3.6 },
  { x:  33, z: 104, rx: 4.6, rz: 5.0, h: 3.8 },
  { x: -36, z: 124, rx: 5.2, rz: 4.6, h: 4.0 },
  { x:  27, z: 138, rx: 4.4, rz: 4.2, h: 3.4 },
  { x: -24, z: 146, rx: 4.0, rz: 3.8, h: 3.2 },
  { x:  30, z: -92, rx: 5.0, rz: 4.4, h: 3.6 },
  { x: -33, z: -104, rx: 4.6, rz: 5.0, h: 3.8 },
  { x:  36, z: -124, rx: 5.2, rz: 4.6, h: 4.0 },
  { x: -27, z: -138, rx: 4.4, rz: 4.2, h: 3.4 },
  { x:  24, z: -146, rx: 4.0, rz: 3.8, h: 3.2 },
  // Side rocks flanking the rear road further out
  { x: -52, z:  86, rx: 5.0, rz: 6.0, h: 4.6 },
  { x:  52, z:  86, rx: 5.0, rz: 6.0, h: 4.6 },
  { x: -52, z: -86, rx: 5.0, rz: 6.0, h: 4.6 },
  { x:  52, z: -86, rx: 5.0, rz: 6.0, h: 4.6 },
  { x: -50, z: 128, rx: 5.5, rz: 6.5, h: 4.8 },
  { x:  50, z: -128, rx: 5.5, rz: 6.5, h: 4.8 },
];

// Low tactical cover walls & crates (grant 35% cover damage reduction nearby)
export const COVERS = [
  // Center bridge approaches
  { x:  -5.5, z:  13, w: 4.2, ry:  0.1, kind: 'wall' },
  { x:   5.5, z:  13, w: 4.2, ry: -0.1, kind: 'wall' },
  { x:  -5.5, z: -13, w: 4.2, ry: -0.1, kind: 'wall' },
  { x:   5.5, z: -13, w: 4.2, ry:  0.1, kind: 'wall' },
  // West pass cover
  { x: -43,   z:  16, w: 4.0, ry:  0.2, kind: 'wall' },
  { x: -43,   z: -16, w: 4.0, ry: -0.2, kind: 'wall' },
  { x: -37,   z:  36, w: 3.4, ry:  0.4, kind: 'crate' },
  { x: -37,   z: -36, w: 3.4, ry: -0.4, kind: 'crate' },
  // East mesa cover
  { x:  43,   z:  16, w: 4.0, ry: -0.15, kind: 'wall' },
  { x:  43,   z: -16, w: 4.0, ry:  0.15, kind: 'wall' },
  { x:  38,   z:  36, w: 3.4, ry: -0.3, kind: 'crate' },
  { x:  38,   z: -36, w: 3.4, ry:  0.3, kind: 'crate' },
  // Mid-lane crossroad bunkers
  { x:   0,   z:  35, w: 5.0, ry: 0, kind: 'wall' },
  { x:   0,   z: -35, w: 5.0, ry: 0, kind: 'wall' },
  // Base flag defense barricades
  { x: -11,   z:  54, w: 4.4, ry:  0.35, kind: 'wall' },
  { x:  11,   z:  54, w: 4.4, ry: -0.35, kind: 'wall' },
  { x:   0,   z:  51, w: 4.6, ry:  0,    kind: 'wall' },
  { x: -11,   z: -54, w: 4.4, ry: -0.35, kind: 'wall' },
  { x:  11,   z: -54, w: 4.4, ry:  0.35, kind: 'wall' },
  { x:   0,   z: -51, w: 4.6, ry:  0,    kind: 'wall' },
  // Supply crates near flags
  { x: -14,   z:  66, w: 2.6, ry:  0.2, kind: 'crate' },
  { x:  14,   z:  66, w: 2.6, ry: -0.2, kind: 'crate' },
  { x: -14,   z: -66, w: 2.6, ry: -0.2, kind: 'crate' },
  { x:  14,   z: -66, w: 2.6, ry:  0.2, kind: 'crate' },
];

export function heightAt(x, z) {
  let y = 0;
  // River bed depression
  const rz = riverCenterZ(x);
  const dRiver = Math.abs(z - rz);
  if (dRiver < 7.2) {
    // Check if on a solid bridge (west/center) -> flat deck at y = 0.35
    for (const b of MAP.BRIDGES) {
      if (!b.isFord && Math.abs(x - b.x) <= b.w * 0.52 && dRiver < 6.5) {
        return 0.35;
      }
    }
    const t = Math.max(0, 1 - dRiver / 7.2);
    const depth = (Math.abs(x - MAP.BRIDGES[2].x) <= MAP.BRIDGES[2].w * 0.52) ? -0.28 : -1.35;
    y += depth * t * t;
  }
  // Smooth hills
  for (let i = 0; i < HILLS.length; i++) {
    const hl = HILLS[i];
    const dx = x - hl.x, dz = z - hl.z;
    const d2 = dx * dx + dz * dz;
    const r2 = hl.r * hl.r;
    if (d2 < r2 * 2.2) {
      y += hl.h * Math.exp(-d2 / (r2 * 0.65));
    }
  }
  // Gentle dunes near outer edges
  y += Math.sin(x * 0.055) * Math.cos(z * 0.04) * 0.18;
  return y;
}

export function isInsideCliff(x, z, pad = 0) {
  for (let i = 0; i < CLIFFS.length; i++) {
    const c = CLIFFS[i];
    const dx = (x - c.x) / (c.rx + pad);
    const dz = (z - c.z) / (c.rz + pad);
    if (dx * dx + dz * dz <= 1.0) return true;
  }
  return false;
}

export function isInEnemySpawn(team, x, z) {
  // Team 0 (Blue) cannot enter Red's far-behind spawn (z <= -88)
  // Team 1 (Red) cannot enter Blue's far-behind spawn (z >= 88)
  return team === 0 ? z <= MAP.SPAWN_PROTECT_Z[1] : z >= MAP.SPAWN_PROTECT_Z[0];
}

export function isInOwnSpawn(team, x, z) {
  return team === 0 ? z >= MAP.SPAWN_PROTECT_Z[0] : z <= MAP.SPAWN_PROTECT_Z[1];
}

export function nearCover(x, z) {
  for (let i = 0; i < COVERS.length; i++) {
    const c = COVERS[i];
    const dx = x - c.x, dz = z - c.z;
    if (dx * dx + dz * dz <= 13.5) return true;
  }
  return false;
}

export function isWalkable(x, z, team = -1) {
  if (Math.abs(x) > MAP.HALF_W - 2.5 || Math.abs(z) > MAP.HALF_L - 2.5) return false;
  if (team >= 0 && isInEnemySpawn(team, x, z)) return false;
  if (isDeepRiver(x, z)) return false;
  if (isInsideCliff(x, z, 1.35)) return false;
  return true;
}

// Line of sight check: cliffs block blaster/rocket fire!
export function hasLineOfSight(x1, z1, x2, z2) {
  const dx = x2 - x1, dz = z2 - z1;
  const dist = Math.hypot(dx, dz);
  if (dist < 1.5) return true;
  const steps = Math.ceil(dist / 1.8);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (isInsideCliff(x1 + dx * t, z1 + dz * t, -0.3)) return false;
  }
  return true;
}

// ---------------- Navigation Grid & Fast A* Pathfinding ----------------
const GW = Math.floor((MAP.HALF_W * 2) / MAP.CELL); // 68
const GH = Math.floor((MAP.HALF_L * 2) / MAP.CELL); // 112
const navBlocked = new Uint8Array(GW * GH);

function worldToGrid(x, z) {
  const gx = Math.max(0, Math.min(GW - 1, Math.floor((x + MAP.HALF_W) / MAP.CELL)));
  const gz = Math.max(0, Math.min(GH - 1, Math.floor((z + MAP.HALF_L) / MAP.CELL)));
  return [gx, gz];
}

function gridToWorld(gx, gz) {
  return {
    x: -MAP.HALF_W + (gx + 0.5) * MAP.CELL,
    z: -MAP.HALF_L + (gz + 0.5) * MAP.CELL,
  };
}

// Precompute static walkability grid
for (let gz = 0; gz < GH; gz++) {
  for (let gx = 0; gx < GW; gx++) {
    const p = gridToWorld(gx, gz);
    navBlocked[gz * GW + gx] = isWalkable(p.x, p.z, -1) ? 0 : 1;
  }
}

function canWalkCell(gx, gz, team) {
  if (gx < 0 || gx >= GW || gz < 0 || gz >= GH) return false;
  if (navBlocked[gz * GW + gx]) return false;
  if (team >= 0) {
    const wz = -MAP.HALF_L + (gz + 0.5) * MAP.CELL;
    if (isInEnemySpawn(team, 0, wz)) return false;
  }
  return true;
}

function nearestWalkableCell(gx, gz, team) {
  if (canWalkCell(gx, gz, team)) return [gx, gz];
  for (let r = 1; r <= 12; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        if (canWalkCell(gx + dx, gz + dz, team)) return [gx + dx, gz + dz];
      }
    }
  }
  return [gx, gz];
}

function segmentWalkable(x1, z1, x2, z2, team) {
  const dist = Math.hypot(x2 - x1, z2 - z1);
  const steps = Math.ceil(dist / 1.4);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (!isWalkable(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t, team)) return false;
  }
  return true;
}

// Reusable typed arrays for zero-GC A*
const gScore = new Float32Array(GW * GH);
const cameFrom = new Int32Array(GW * GH);
const closed = new Uint8Array(GW * GH);
const heapIdx = new Int32Array(GW * GH + 4);
const heapF = new Float32Array(GW * GH + 4);

const DIRS = [
  [1, 0, 1.0], [-1, 0, 1.0], [0, 1, 1.0], [0, -1, 1.0],
  [1, 1, 1.414], [-1, 1, 1.414], [1, -1, 1.414], [-1, -1, 1.414],
];

export function findPath(x1, z1, x2, z2, team = -1) {
  // Clamp destination out of enemy spawn if needed
  let tx = Math.max(-MAP.HALF_W + 3, Math.min(MAP.HALF_W - 3, x2));
  let tz = Math.max(-MAP.HALF_L + 3, Math.min(MAP.HALF_L - 3, z2));
  if (team === 0 && tz < MAP.SPAWN_PROTECT_Z[1] + 2) tz = MAP.SPAWN_PROTECT_Z[1] + 2;
  if (team === 1 && tz > MAP.SPAWN_PROTECT_Z[0] - 2) tz = MAP.SPAWN_PROTECT_Z[0] - 2;

  // Fast direct path check
  if (isWalkable(tx, tz, team) && segmentWalkable(x1, z1, tx, tz, team)) {
    return [{ x: tx, z: tz }];
  }

  let [sx, sz] = worldToGrid(x1, z1);
  let [ex, ez] = worldToGrid(tx, tz);
  [sx, sz] = nearestWalkableCell(sx, sz, team);
  [ex, ez] = nearestWalkableCell(ex, ez, team);
  if (sx === ex && sz === ez) {
    const p = gridToWorld(ex, ez);
    return [p];
  }

  const N = GW * GH;
  gScore.fill(1e9);
  cameFrom.fill(-1);
  closed.fill(0);

  const startId = sz * GW + sx;
  const endId = ez * GW + ex;
  gScore[startId] = 0;

  let hLen = 0;
  const push = (id, f) => {
    let i = ++hLen;
    while (i > 1) {
      const p = i >> 1;
      if (heapF[p] <= f) break;
      heapIdx[i] = heapIdx[p]; heapF[i] = heapF[p];
      i = p;
    }
    heapIdx[i] = id; heapF[i] = f;
  };
  const pop = () => {
    const top = heapIdx[1];
    const lastId = heapIdx[hLen], lastF = heapF[hLen];
    hLen--;
    if (hLen > 0) {
      let i = 1;
      while (true) {
        let l = i << 1, r = l + 1, s = i;
        if (l <= hLen && heapF[l] < lastF) s = l;
        if (r <= hLen && heapF[r] < (s === i ? lastF : heapF[s])) s = r;
        if (s === i) break;
        heapIdx[i] = heapIdx[s]; heapF[i] = heapF[s];
        i = s;
      }
      heapIdx[i] = lastId; heapF[i] = lastF;
    }
    return top;
  };

  push(startId, Math.hypot(ex - sx, ez - sz));
  let found = false;
  let bestId = startId, bestDist = Math.hypot(ex - sx, ez - sz);

  while (hLen > 0) {
    const cur = pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === endId) { found = true; break; }

    const cx = cur % GW, cz = (cur / GW) | 0;
    const dEnd = Math.hypot(ex - cx, ez - cz);
    if (dEnd < bestDist) { bestDist = dEnd; bestId = cur; }

    const cg = gScore[cur];
    for (let d = 0; d < 8; d++) {
      const nx = cx + DIRS[d][0], nz = cz + DIRS[d][1];
      if (!canWalkCell(nx, nz, team)) continue;
      // Prevent corner cutting on diagonals
      if (d >= 4 && (!canWalkCell(cx + DIRS[d][0], cz, team) || !canWalkCell(cx, cz + DIRS[d][1], team))) continue;
      const nid = nz * GW + nx;
      if (closed[nid]) continue;
      const ng = cg + DIRS[d][2];
      if (ng < gScore[nid]) {
        gScore[nid] = ng;
        cameFrom[nid] = cur;
        push(nid, ng + Math.hypot(ex - nx, ez - nz));
      }
    }
  }

  // Reconstruct path
  const raw = [];
  let cur = found ? endId : bestId;
  while (cur !== -1 && cur !== startId) {
    const gx = cur % GW, gz = (cur / GW) | 0;
    raw.push(gridToWorld(gx, gz));
    cur = cameFrom[cur];
  }
  raw.reverse();
  if (!raw.length) return [{ x: tx, z: tz }];

  // String-pull / smooth waypoints so movement looks natural
  const smooth = [];
  let anchor = { x: x1, z: z1 };
  let i = 0;
  while (i < raw.length) {
    let far = i;
    for (let j = raw.length - 1; j > i; j--) {
      if (segmentWalkable(anchor.x, anchor.z, raw[j].x, raw[j].z, team)) {
        far = j;
        break;
      }
    }
    smooth.push(raw[far]);
    anchor = raw[far];
    i = far + 1;
  }
  return smooth;
}

// ---------------- 3D Terrain & Props Builder ----------------
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function makeGroundTexture() {
  const S = 1024, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#a48c67';
  g.fillRect(0, 0, S, S);
  const R = mulberry32(7);
  for (let i = 0; i < 11000; i++) {
    const v = R();
    g.fillStyle = v < 0.5
      ? 'rgba(70,52,32,' + (0.05 + R() * 0.11) + ')'
      : 'rgba(235,215,180,' + (0.04 + R() * 0.11) + ')';
    const s = 1 + R() * 3;
    g.fillRect(R() * S, R() * S, s, s);
  }
  for (let i = 0; i < 70; i++) {
    const x = R() * S, y = R() * S, r = 30 + R() * 110;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, R() < 0.5 ? 'rgba(115,92,62,.15)' : 'rgba(218,196,156,.13)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(8, 12);
  t.anisotropy = 4;
  return t;
}

export function buildTerrainMesh(scene) {
  const R = mulberry32(19);
  const group = new THREE.Group();

  // 1. Displaced heightfield terrain mesh
  const segX = 110, segZ = 260;
  const geo = new THREE.PlaneGeometry(MAP.HALF_W * 2 + 40, MAP.HALF_L * 2 + 40, segX, segZ);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cSand = new THREE.Color('#c8b08a');
  const cHill = new THREE.Color('#d9c5a0');
  const cBank = new THREE.Color('#8f7b5c');
  const cPath = new THREE.Color('#b49b73');
  const cTmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = heightAt(x, z);
    pos.setY(i, y);

    if (y < -0.25) cTmp.copy(cBank);
    else if (y > 1.2) cTmp.copy(cSand).lerp(cHill, Math.min(1, (y - 1.2) / 2.2));
    else cTmp.copy(cSand);

    // Subtle worn road tint along the 3 main lanes
    const onLane = Math.abs(x) < 5.5 || Math.abs(x + 43) < 4.5 || Math.abs(x - 43) < 4.5;
    const rearRoad = Math.abs(x) < 5.5 && Math.abs(z) >= 70;
    if ((onLane && Math.abs(z) < 98 || rearRoad) && Math.abs(z) < MAP.HALF_L - 3 && y > -0.2) cTmp.lerp(cPath, rearRoad ? 0.5 : 0.35);

    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const groundMat = new THREE.MeshLambertMaterial({
    map: makeGroundTexture(),
    vertexColors: true,
  });
  const ground = new THREE.Mesh(geo, groundMat);
  ground.receiveShadow = true;
  group.add(ground);

  // 2. River water surface
  const waterGeo = new THREE.PlaneGeometry(MAP.HALF_W * 2 + 40, 16, 80, 4);
  waterGeo.rotateX(-Math.PI / 2);
  const wPos = waterGeo.attributes.position;
  for (let i = 0; i < wPos.count; i++) {
    const wx = wPos.getX(i), wz = wPos.getZ(i);
    wPos.setZ(i, wz + riverCenterZ(wx));
  }
  waterGeo.computeVertexNormals();
  const waterMat = new THREE.MeshLambertMaterial({
    color: '#3f7ea3',
    transparent: true,
    opacity: 0.84,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = -0.35;
  group.add(water);

  // 3. Bridges & East Ford markers
  const deckMat = new THREE.MeshLambertMaterial({ color: '#6b6862', flatShading: true });
  const railMat = new THREE.MeshLambertMaterial({ color: '#45484e', flatShading: true });
  const fordMat = new THREE.MeshLambertMaterial({ color: '#b89f78', flatShading: true });
  for (const b of MAP.BRIDGES) {
    const rz = riverCenterZ(b.x);
    if (!b.isFord) {
      const deck = new THREE.Mesh(new THREE.BoxGeometry(b.w, 0.5, 13.5), deckMat);
      deck.position.set(b.x, 0.12, rz);
      deck.receiveShadow = true; deck.castShadow = true;
      group.add(deck);
      for (const sx of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.85, 13.2), railMat);
        rail.position.set(b.x + sx * (b.w * 0.5 - 0.25), 0.65, rz);
        rail.castShadow = true;
        group.add(rail);
      }
    } else {
      // Stepping stones / shallow gravel ford
      for (let k = -4; k <= 4; k++) {
        const st = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 0.35, 6), fordMat);
        st.position.set(b.x + (k % 2 ? -b.w * 0.42 : b.w * 0.42), -0.1, rz + k * 1.3);
        group.add(st);
      }
    }
  }

  // 4. Cliffs / Rock Walls
  const cliffMat1 = new THREE.MeshLambertMaterial({ color: '#7a654b', flatShading: true });
  const cliffMat2 = new THREE.MeshLambertMaterial({ color: '#695742', flatShading: true });
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  for (const c of CLIFFS) {
    const baseY = heightAt(c.x, c.z);
    // Main crag
    const m = new THREE.Mesh(rockGeo, cliffMat1);
    m.position.set(c.x, baseY + c.h * 0.36, c.z);
    m.scale.set(c.rx * 1.05, c.h * 0.62, c.rz * 1.05);
    m.rotation.set(0.15, c.ridge ? (R() - 0.5) * 0.25 : R() * Math.PI, 0.1);
    m.castShadow = true; m.receiveShadow = true;
    group.add(m);
    // Secondary shoulder rocks
    for (let k = 0; k < 2; k++) {
      const a = R() * Math.PI * 2;
      const m2 = new THREE.Mesh(rockGeo, cliffMat2);
      m2.position.set(c.x + Math.cos(a) * c.rx * 0.45, baseY + c.h * 0.22, c.z + Math.sin(a) * c.rz * 0.45);
      m2.scale.set(c.rx * 0.58, c.h * 0.42, c.rz * 0.58);
      m2.rotation.set(R(), R(), R());
      m2.castShadow = true; m2.receiveShadow = true;
      group.add(m2);
    }
  }

  // 5. Low Cover Walls & Crates
  const wallMat = new THREE.MeshLambertMaterial({ color: '#7e7970', flatShading: true });
  const crateMat = new THREE.MeshLambertMaterial({ color: '#5d636b', flatShading: true });
  const trimMat = new THREE.MeshLambertMaterial({ color: '#3d424a', flatShading: true });
  for (const cv of COVERS) {
    const y = heightAt(cv.x, cv.z);
    if (cv.kind === 'wall') {
      const w = new THREE.Mesh(new THREE.BoxGeometry(cv.w, 1.05, 0.72), wallMat);
      w.position.set(cv.x, y + 0.48, cv.z);
      w.rotation.y = cv.ry;
      w.castShadow = true; w.receiveShadow = true;
      group.add(w);
    } else {
      const s = 1.25;
      const c1 = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.85, s), crateMat);
      c1.position.set(cv.x, y + s * 0.42, cv.z);
      c1.rotation.y = cv.ry;
      c1.castShadow = true; c1.receiveShadow = true;
      group.add(c1);
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(s * 1.03, 0.14, s * 1.03), trimMat);
      b1.position.set(cv.x, y + s * 0.55, cv.z);
      b1.rotation.y = cv.ry;
      group.add(b1);
      const c2 = new THREE.Mesh(new THREE.BoxGeometry(s * 0.75, s * 0.65, s * 0.75), crateMat);
      c2.position.set(cv.x + 1.15, y + s * 0.32, cv.z + 0.45);
      c2.rotation.y = cv.ry + 0.4;
      c2.castShadow = true; c2.receiveShadow = true;
      group.add(c2);
    }
  }

  // 6. Far-Behind Respawn Staging Zones (subtle landing pads + rear beacons)
  const padMat = [
    new THREE.MeshBasicMaterial({ color: 0x2f80ed, transparent: true, opacity: 0.22, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: 0xd8342a, transparent: true, opacity: 0.22, depthWrite: false }),
  ];
  const lineMat = [
    new THREE.MeshBasicMaterial({ color: 0x4db4ff, transparent: true, opacity: 0.45, depthWrite: false }),
    new THREE.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.45, depthWrite: false }),
  ];
  for (let team = 0; team < 2; team++) {
    const sz = MAP.SPAWN_Z[team];
    const py = heightAt(0, sz) + 0.06;
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(46, 14), padMat[team]);
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(0, py, sz);
    group.add(pad);
    // Rear road strip from the flag to the spawn pad
    const fz = MAP.FLAG_POS[team].z;
    const roadLen = Math.abs(sz - fz) - 10;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(7.5, roadLen), new THREE.MeshLambertMaterial({ color: '#b39a70' }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, heightAt(0, (sz + fz) / 2) + 0.03, (sz + fz) / 2 + (team === 0 ? 3 : -3));
    road.receiveShadow = true;
    group.add(road);
    // Subtle boundary line showing spawn-protection edge
    const pz = MAP.SPAWN_PROTECT_Z[team];
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(64, 0.45), lineMat[team]);
    bar.rotation.x = -Math.PI / 2;
    bar.position.set(0, heightAt(0, pz) + 0.08, pz);
    group.add(bar);
  }

  // 7. Capture Flags (Gold goal rings + 3D Flagpoles with animated banners)
  const flagVisuals = [];
  const poleMat = new THREE.MeshLambertMaterial({ color: '#d6d2c8' });
  const goldMat = new THREE.MeshBasicMaterial({ color: 0xf4c430, transparent: true, opacity: 0.85, depthWrite: false });
  const fillMats = [
    new THREE.MeshBasicMaterial({ color: 0xff4436, transparent: true, opacity: 0.28, depthWrite: false }), // Red capturing Blue flag
    new THREE.MeshBasicMaterial({ color: 0x3fa0ff, transparent: true, opacity: 0.28, depthWrite: false }), // Blue capturing Red flag
  ];
  const bannerColors = [0x2f80ed, 0xd8342a];

  for (let team = 0; team < 2; team++) {
    const fp = MAP.FLAG_POS[team];
    const fy = heightAt(fp.x, fp.z);

    // Base plinth
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.45, 0.45, 8), railMat);
    plinth.position.set(fp.x, fy + 0.2, fp.z);
    plinth.castShadow = true; plinth.receiveShadow = true;
    group.add(plinth);

    // Tall flagpole
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 7.6, 8), poleMat);
    pole.position.set(fp.x, fy + 4.0, fp.z);
    pole.castShadow = true;
    group.add(pole);

    // Gold finial orb
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), new THREE.MeshLambertMaterial({ color: 0xf4c430 }));
    orb.position.set(fp.x, fy + 7.9, fp.z);
    group.add(orb);

    // Animated banner
    const bannerMat = new THREE.MeshLambertMaterial({ color: bannerColors[team], side: THREE.DoubleSide });
    const banner = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.65), bannerMat);
    banner.position.set(fp.x + 1.65, fy + 6.8, fp.z);
    group.add(banner);

    // Gold capture zone ring
    const ringGeo = new THREE.RingGeometry(MAP.FLAG_RADIUS - 0.35, MAP.FLAG_RADIUS, 48);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, goldMat);
    // Follow the ground so raised terrain never hides part of the ring
    {
      const pos = ringGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vz = pos.getZ(i);
        pos.setY(i, heightAt(fp.x + vx, fp.z + vz) - fy + 0.14);
      }
      pos.needsUpdate = true;
    }
    ring.position.set(fp.x, fy, fp.z);
    group.add(ring);

    // Capture progress fill disc (scales 0..1 with capture progress)
    const fillGeo = new THREE.CircleGeometry(MAP.FLAG_RADIUS - 0.38, 40);
    fillGeo.rotateX(-Math.PI / 2);
    const fill = new THREE.Mesh(fillGeo, fillMats[team]);
    fill.position.set(fp.x, fy + 0.1, fp.z);
    fill.scale.setScalar(0.001);
    fill.visible = false;
    group.add(fill);

    flagVisuals.push({ banner, baseY: fy, fill });
  }

  scene.add(group);
  return { group, flagVisuals };
}
