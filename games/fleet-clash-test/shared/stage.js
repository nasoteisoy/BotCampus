// Shared three.js stage for Fleet Clash: renderer, space backdrop, smooth camera rig with
// trauma shake, particles, tweens, picking, and the juice helpers every concept uses.
import * as THREE from './three.module.min.js';
import { Particles } from './particles.js';
import { buildShip as buildCapital, HULL_DIM } from './ships/battleship3d.js';
import { ShipLook, buildShip as buildFighterMesh } from './ships/spaceship3d.js';

export { THREE };
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const ease = { out: (t) => 1 - (1 - t) ** 3, inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), back: (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2 };

function backdrop(scene) {
  const c = document.createElement('canvas'); c.width = 16; c.height = 256;
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#0a1030'); gr.addColorStop(0.55, '#060a1c'); gr.addColorStop(1, '#140a24');
  g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  scene.background = tex;
  const n = 1400, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3().randomDirection().multiplyScalar(90 + Math.random() * 60);
    pos.set([v.x, v.y, v.z], i * 3);
    const k = 0.5 + Math.random() * 0.5, tint = Math.random();
    col.set(tint < 0.15 ? [k, k * 0.8, k * 0.6] : tint < 0.3 ? [k * 0.7, k * 0.8, k] : [k, k, k], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const stars = new THREE.Points(geo, new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false }));
  scene.add(stars);
  // two soft nebula glows far away
  const glow = (color, x, y, z, s) => {
    const cc = document.createElement('canvas'); cc.width = cc.height = 128;
    const gg = cc.getContext('2d'), rg = gg.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, color); rg.addColorStop(1, 'rgba(0,0,0,0)'); gg.fillStyle = rg; gg.fillRect(0, 0, 128, 128);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cc), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
    sp.position.set(x, y, z); sp.scale.set(s, s, 1); scene.add(sp);
  };
  glow('rgba(110,60,200,0.7)', -60, -30, -80, 120);
  glow('rgba(30,120,200,0.6)', 70, 20, -60, 100);
  return stars;
}

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  const stars = backdrop(scene);
  scene.add(new THREE.HemisphereLight(0x9fc4ff, 0x1a1030, 1.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.position.set(6, 14, 8); scene.add(sun);
  const rim = new THREE.DirectionalLight(0x8a6bff, 1.2); rim.position.set(-8, 4, -10); scene.add(rim);
  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 400);
  const fx = new Particles(scene, 2200, true, 1.4);
  const smoke = new Particles(scene, 900, false, 1.2);
  const rig = { pos: new THREE.Vector3(0, 14, 12), look: new THREE.Vector3(), toPos: new THREE.Vector3(0, 14, 12), toLook: new THREE.Vector3(), speed: 3 };
  let trauma = 0, shakeT = 0;
  const tweens = [], frames = [];
  const flashEl = document.createElement('div'); flashEl.className = 'flash'; document.body.appendChild(flashEl);

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  const clock = new THREE.Clock(); // r169: Timer is not in core yet
  renderer.setAnimationLoop(() => {
    const dt = Math.min(Math.max(clock.getDelta(), 0), 0.1);
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i]; tw.t += dt;
      if (tw.t < tw.delay) continue;
      const k = Math.min(1, (tw.t - tw.delay) / tw.dur);
      tw.fn(tw.ease ? tw.ease(k) : k, k);
      if (k >= 1) { tweens.splice(i, 1); if (tw.done) tw.done(); }
    }
    frames.forEach((f) => f(dt));
    const a = 1 - Math.exp(-rig.speed * dt);
    rig.pos.lerp(rig.toPos, a); rig.look.lerp(rig.toLook, a);
    camera.position.copy(rig.pos);
    camera.lookAt(rig.look);
    if (trauma > 0) {
      trauma = Math.max(0, trauma - 1.3 * dt); shakeT += dt * 32;
      const s = trauma * trauma * (REDUCED ? 0.25 : 1);
      camera.position.x += 0.55 * s * Math.sin(shakeT * 1.7); camera.position.y += 0.4 * s * Math.sin(shakeT * 2.3);
      camera.rotateZ(0.05 * s * Math.sin(shakeT * 1.1));
    }
    stars.rotation.y += dt * 0.004;
    fx.update(dt); smoke.update(dt);
    renderer.render(scene, camera);
  });

  const api = {
    THREE, scene, camera, renderer, fx, smoke, rig,
    onFrame(f) { frames.push(f); return () => frames.splice(frames.indexOf(f), 1); },
    tween(dur, fn, opt = {}) { return new Promise((res) => tweens.push({ t: 0, dur, fn, delay: opt.delay || 0, ease: opt.ease === undefined ? ease.out : opt.ease, done: () => { if (opt.done) opt.done(); res(); } })); },
    wait(s) { return api.tween(s, () => {}); },
    shake(amount) { trauma = Math.min(1, trauma + amount); },
    flash(color = '#fff', peak = 0.55) { if (REDUCED) peak *= 0.3; flashEl.style.transition = 'none'; flashEl.style.background = color; flashEl.style.opacity = peak; requestAnimationFrame(() => { flashEl.style.transition = 'opacity .35s'; flashEl.style.opacity = 0; }); },
    // Point the camera at a board: fit a w×d rectangle around `center`, tilted `tilt` radians from straight down.
    frame(center, w, d, tilt = 0.6, instant = false, yaw = 0) {
      const vf = THREE.MathUtils.degToRad(camera.fov), hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect);
      const dist = Math.max((w * 0.56) / Math.tan(hf / 2), (d * 0.62 * Math.cos(tilt * 0.6)) / Math.tan(vf / 2));
      const off = new THREE.Vector3(Math.sin(yaw) * Math.sin(tilt), Math.cos(tilt), Math.cos(yaw) * Math.sin(tilt)).multiplyScalar(dist);
      rig.toPos.copy(center).add(off); rig.toLook.copy(center);
      if (instant) { rig.pos.copy(rig.toPos); rig.look.copy(rig.toLook); }
    },
    pick(clientX, clientY, objects) {
      const r = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, camera);
      return ray.intersectObjects(objects, false)[0] || null;
    },
    toScreen(v) {
      camera.updateMatrixWorld();
      const p = v.clone().project(camera), r = canvas.getBoundingClientRect();
      return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height };
    },
    explode(p, big = 1) {
      for (let i = 0; i < 46 * big; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar((2 + Math.random() * 5) * big);
        const hot = Math.random();
        fx.spawn(p.x, p.y, p.z, v.x, v.y * 0.8 + 1.5, v.z, 0.5 + Math.random() * 0.6, 0.35 * big, 0.05, 1, hot < 0.5 ? 0.85 : 0.5, hot < 0.3 ? 0.5 : 0.15, 1, 2.2, 0);
      }
      for (let i = 0; i < 14 * big; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(0.8 + Math.random());
        smoke.spawn(p.x, p.y + 0.1, p.z, v.x, Math.abs(v.y) + 0.6, v.z, 1.4 + Math.random(), 0.35 * big, 1.3 * big, 0.12, 0.1, 0.12, 0.75, 1.2, -0.25);
      }
      fx.spawn(p.x, p.y, p.z, 0, 0, 0, 0.25, 2.6 * big, 0.4, 1, 0.95, 0.7, 1, 0, 0);
    },
    puff(p, color = [0.4, 0.85, 1]) {
      for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; fx.spawn(p.x, p.y + 0.05, p.z, Math.cos(a) * 2.2, 0.3, Math.sin(a) * 2.2, 0.5, 0.2, 0.05, ...color, 0.9, 3, 0); }
    },
    // expanding flat ring on the board (miss splash / radar ping)
    ring(p, color = 0x6fd3ff, size = 1.6, dur = 0.7) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 40), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
      m.rotation.x = -Math.PI / 2; m.position.copy(p); m.position.y += 0.06; scene.add(m);
      return api.tween(dur, (t) => { m.scale.setScalar(0.3 + t * size); m.material.opacity = 1 - t; }, { done: () => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); } });
    },
    // glowing bolt from a to b along an arc; resolves on impact
    bolt(a, b, color = 0xffd23f, dur = 0.55, arc = 3) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color }));
      scene.add(m);
      const c = new THREE.Color(color), mid = a.clone().lerp(b, 0.5); mid.y += arc;
      const bez = (t) => new THREE.Vector3().copy(a).multiplyScalar((1 - t) ** 2).addScaledVector(mid, 2 * (1 - t) * t).addScaledVector(b, t * t);
      return api.tween(dur, (t) => { const p = bez(t); m.position.copy(p); fx.spawn(p.x, p.y, p.z, 0, 0, 0, 0.3, 0.32, 0.02, c.r, c.g, c.b, 0.9, 0, 0); }, { ease: (t) => t * t * (1.6 - 0.6 * t), done: () => { scene.remove(m); m.geometry.dispose(); m.material.dispose(); } });
    },
  };
  return api;
}

// ---------- boards ----------
// A flat holo grid of n×m tiles (InstancedMesh, one draw call) centred at origin of its group.
export function makeGrid(n, m = n, cell = 1, tint = 0x4aa3ff) {
  const g = new THREE.Group();
  const tileGeo = new THREE.BoxGeometry(cell * 0.92, 0.06, cell * 0.92);
  const tiles = new THREE.InstancedMesh(tileGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.2, transparent: true, opacity: 0.82, emissive: 0x0a1428, emissiveIntensity: 1 }), n * m);
  const base = new THREE.Color(tint).multiplyScalar(0.22), mat = new THREE.Matrix4();
  const pos = (i) => new THREE.Vector3((i % n - (n - 1) / 2) * cell, 0, (Math.floor(i / n) - (m - 1) / 2) * cell);
  for (let i = 0; i < n * m; i++) { mat.makeTranslation(pos(i)); tiles.setMatrixAt(i, mat); tiles.setColorAt(i, base); }
  g.add(tiles);
  const pts = [];
  for (let x = 0; x <= n; x++) pts.push((x - n / 2) * cell, 0.04, -m / 2 * cell, (x - n / 2) * cell, 0.04, m / 2 * cell);
  for (let z = 0; z <= m; z++) pts.push(-n / 2 * cell, 0.04, (z - m / 2) * cell, n / 2 * cell, 0.04, (z - m / 2) * cell);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: tint, transparent: true, opacity: 0.55 })));
  const frame = new THREE.Mesh(new THREE.BoxGeometry(n * cell + 0.5, 0.18, m * cell + 0.5), new THREE.MeshStandardMaterial({ color: 0x141b30, metalness: 0.6, roughness: 0.4, emissive: new THREE.Color(tint).multiplyScalar(0.15) }));
  frame.position.y = -0.1; g.add(frame);
  const colors = new Array(n * m).fill(null);
  return {
    group: g, tiles, frame, n, m, cell, base,
    cellPos: (i) => g.localToWorld(pos(i)),
    localPos: pos,
    setTile(i, color) { colors[i] = color; tiles.setColorAt(i, color === null ? base : new THREE.Color(color)); tiles.instanceColor.needsUpdate = true; },
    clearTiles() { for (let i = 0; i < n * m; i++) { colors[i] = null; tiles.setColorAt(i, base); } tiles.instanceColor.needsUpdate = true; },
    tileColor: (i) => colors[i],
  };
}

// Marker pools (one draw call each): miss = cyan disc, hit = red glowing pillar.
export function makeMarkers(parent, cap = 128) {
  const missGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.05, 16), hitGeo = new THREE.CylinderGeometry(0.22, 0.3, 0.5, 8);
  const miss = new THREE.InstancedMesh(missGeo, new THREE.MeshBasicMaterial({ color: 0x6fd3ff }), cap);
  const hit = new THREE.InstancedMesh(hitGeo, new THREE.MeshStandardMaterial({ color: 0xff4a2a, emissive: 0xff3a10, emissiveIntensity: 1.4 }), cap);
  const warm = new THREE.InstancedMesh(missGeo, new THREE.MeshBasicMaterial({ color: 0xffa040 }), cap);
  [miss, hit, warm].forEach((im) => { im.count = 0; im.frustumCulled = false; parent.add(im); });
  const m4 = new THREE.Matrix4();
  const put = (im, p, y = 0.08) => { m4.makeTranslation(p.x, p.y + y, p.z); im.setMatrixAt(im.count++, m4); im.instanceMatrix.needsUpdate = true; };
  return {
    miss: (p) => put(miss, p, 0.08), hit: (p) => put(hit, p, 0.3), warm: (p) => put(warm, p, 0.08),
    clear() { miss.count = hit.count = warm.count = 0; },
    hitMesh: hit,
  };
}

// ---------- ships (parts-library space-ships3d) ----------
const CAP_HULL = { 1: 'corvette', 2: 'corvette', 3: 'frigate', 4: 'dreadnought', 5: 'dreadnought' };
const CAP_PARTS = {
  corvette: { hull: 'corvette', armor: 'plated', shield: 'none', guns: 'laser', hangar: 'none', engine: 'ion' },
  frigate: { hull: 'frigate', armor: 'reactive', shield: 'none', guns: 'missile', hangar: 'none', engine: 'fusion' },
  cruiser: { hull: 'cruiser', armor: 'heavy', shield: 'none', guns: 'pulse', hangar: 'bay', engine: 'fusion' },
  dreadnought: { hull: 'dreadnought', armor: 'plated', shield: 'none', guns: 'rail', hangar: 'bay', engine: 'ion' },
};
export const TEAM = { me: { primary: '#2f80ed', secondary: '#ffd23f' }, foe: { primary: '#d83a3a', secondary: '#ffb340' } };

// A capital ship spanning `len` cells along +X (nose +X). hullId overrides the size pick.
export function capitalShip(len, team = 'me', cell = 1, hullId) {
  const hid = hullId || CAP_HULL[len];
  const mesh = buildCapital(CAP_PARTS[hid], TEAM[team]);
  const L = HULL_DIM[hid][0];
  mesh.scale.setScalar((len * cell * 0.9) / L);
  const holder = new THREE.Group(); holder.add(mesh); holder.userData.mesh = mesh;
  return holder;
}
// A single-cell fighter (nose +Z in the library; turned to +X here to match capitals).
export function fighterShip(team = 'me', role = 'fighter') {
  const parts = {
    fighter: { hull: 'brick', wings: 'swept', engines: 'twin', guns: 'missile', shield: 'none', seats: '2' },
    scout: { hull: 'arrow', wings: 'delta', engines: 'plasma', guns: 'twin', shield: 'none', seats: '2' },
    heavy: { hull: 'titan', wings: 'broad', engines: 'twin', guns: 'rail', shield: 'none', seats: '2' },
  }[role];
  const look = new ShipLook(); look.setColors(TEAM[team].primary, TEAM[team].secondary);
  const built = buildFighterMesh(parts, look);
  built.root.rotation.y = Math.PI / 2;
  const s = 0.82 / Math.max(built.size.len || 2.4, built.size.x || 1);
  built.root.scale.setScalar(s);
  const holder = new THREE.Group(); holder.add(built.root); holder.userData.mesh = built.root; holder.userData.flames = built.flames;
  return holder;
}
// Ship sinks: lurch, tilt, burn, settle half into the board as a dark wreck (resolves when settled).
export function sinkShip(stage, ship, opts = {}) {
  const start = ship.position.clone(), rz = (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.25);
  const mats = [], char = new THREE.Color(0x1a1512);
  ship.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; mats.push([o.material, o.material.color ? o.material.color.clone() : null]); } });
  let burning = true;
  const burn = stage.onFrame(() => {
    if (!burning && Math.random() > 0.08) return;
    const p = new THREE.Vector3(); ship.getWorldPosition(p);
    if (Math.random() < 0.7) stage.smoke.spawn(p.x + (Math.random() - 0.5), p.y + 0.3, p.z + (Math.random() - 0.5) * 0.6, 0, 1, 0, 1.4, 0.3, 1.2, 0.1, 0.09, 0.1, 0.7, 0.8, -0.3);
    if (Math.random() < 0.5) stage.fx.spawn(p.x + (Math.random() - 0.5), p.y + 0.2, p.z, 0, 1.2, 0, 0.4, 0.3, 0.05, 1, 0.5, 0.1, 1, 1, 0);
  });
  ship.userData.stopBurn = burn;
  return stage.tween(opts.dur || 2.2, (t) => {
    ship.rotation.z = rz * ease.out(Math.min(1, t * 1.6));
    ship.rotation.x = 0.3 * Math.sin(t * 9) * (1 - t);
    ship.position.y = start.y - (opts.depth ?? 0.3) * t;
    mats.forEach(([m, c]) => { if (c) m.color.copy(c).lerp(char, t * 0.8); m.opacity = 1 - 0.35 * t; });
  }, { ease: null, done: () => { burning = false; } });
}
