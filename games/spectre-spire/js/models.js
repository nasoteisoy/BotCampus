// Toy-style models assembled from simple primitives on pivots (no deformed meshes).
// Every moving part is its own group so the view can animate it with springs.
import * as THREE from 'three';

const geoCache = new Map();
const geo = (k, make) => { if (!geoCache.has(k)) geoCache.set(k, make()); return geoCache.get(k); };
const matCache = new Map();
export const mat = (color, opts = {}) => {
  const k = color + JSON.stringify(opts);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts }));
  return matCache.get(k);
};
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
const BOX = () => geo('box', () => new THREE.BoxGeometry(1, 1, 1));
const box = (sx, sy, sz, m, x, y, z) => { const o = mesh(BOX(), m, x, y, z); o.scale.set(sx, sy, sz); return o; };
const pivot = (x, y, z, parent) => { const o = new THREE.Group(); o.position.set(x, y, z); if (parent) parent.add(o); return o; };
const add = (parent, o, sx, sy, sz) => { if (sx !== undefined) o.scale.set(sx, sy ?? sx, sz ?? sx); parent.add(o); return o; };

// ---- hunter: a bobble-headed toy figure on a jointed rig. The view swings the limbs,
// wobbles the head and flops the pompom with springs, so it reads as physical and goofy.
export function makeHunter(color) {
  const g = new THREE.Group();
  const c = mat(color), dark = mat(0x2b2235), skin = mat(0xf6d2b0), white = mat(0xf7f2ea), metal = mat(0xb8c0cc), boot = mat(0x3a2a20);
  const rig = pivot(0, 0, 0, g);              // whole-body tumble + squash
  const hips = pivot(0, 0.5, 0, rig);
  const legL = pivot(-0.13, 0, 0, hips), legR = pivot(0.13, 0, 0, hips);
  for (const leg of [legL, legR]) leg.add(box(0.19, 0.42, 0.22, dark, 0, -0.22, 0), box(0.25, 0.12, 0.34, boot, 0, -0.44, -0.04));
  const torso = pivot(0, 0, 0, hips);
  torso.add(mesh(geo('torso2', () => new THREE.CylinderGeometry(0.27, 0.32, 0.56, 8)), c, 0, 0.3, 0));
  torso.add(box(0.6, 0.09, 0.48, white, 0, 0.08, 0)); // belt
  const pack = pivot(0, 0.36, 0.28, torso);
  pack.add(mesh(geo('tank', () => new THREE.CylinderGeometry(0.15, 0.15, 0.52, 8)), metal, -0.09, 0, 0), mesh(geo('tank'), metal, 0.11, 0, 0));
  pack.add(box(0.46, 0.1, 0.28, c, 0, 0.28, 0));
  const glass = mesh(geo('tankglass', () => new THREE.SphereGeometry(0.11, 8, 6)), new THREE.MeshLambertMaterial({ color: 0x9ff7e0, emissive: 0x3fbf9f, flatShading: true }), 0, 0.37, 0); pack.add(glass);
  const mitt = geo('mitt', () => new THREE.SphereGeometry(0.1, 8, 6));
  const armL = pivot(-0.36, 0.52, 0, torso), armR = pivot(0.36, 0.52, 0, torso);
  armL.add(box(0.14, 0.42, 0.14, c, 0, -0.2, 0), mesh(mitt, white, 0, -0.43, 0));
  armR.add(box(0.14, 0.42, 0.14, c, 0, -0.2, 0), mesh(mitt, white, 0, -0.43, 0));
  const gun = pivot(0.02, -0.42, -0.14, armR); // the vacuum nozzle rides in the right mitt
  gun.add(box(0.16, 0.16, 0.44, white, 0, 0, -0.1), box(0.18, 0.05, 0.46, c, 0, 0.09, -0.1));
  gun.add(mesh(geo('nozzle', () => new THREE.CylinderGeometry(0.09, 0.055, 0.22, 8).rotateX(Math.PI / 2)), metal, 0, 0, -0.42));
  const neck = pivot(0, 0.6, 0, torso);
  const head = pivot(0, 0, 0, neck);         // big round head on a springy neck
  head.add(mesh(geo('head2', () => new THREE.SphereGeometry(0.31, 12, 10)), skin, 0, 0.26, 0));
  head.add(mesh(geo('beanie', () => new THREE.SphereGeometry(0.33, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.42)), c, 0, 0.29, 0));
  head.add(mesh(geo('beanieband', () => new THREE.CylinderGeometry(0.315, 0.315, 0.08, 12)), white, 0, 0.36, 0));
  head.add(mesh(geo('nose', () => new THREE.SphereGeometry(0.05, 6, 4)), mat(0xf0a98a), 0, 0.2, -0.31));
  const eyeW = geo('eyeW', () => new THREE.SphereGeometry(0.075, 8, 6)), pupG = geo('pup', () => new THREE.SphereGeometry(0.038, 6, 4));
  const eyes = [];
  for (const sx of [-1, 1]) {
    const e = pivot(sx * 0.11, 0.29, -0.27, head);
    const w = add(e, mesh(eyeW, white), 1, 1.25, 0.55);
    const pupil = mesh(pupG, dark, 0, 0, -0.04); e.add(pupil);
    const x = new THREE.Group(); x.visible = false; e.add(x);
    for (const r of [0.8, -0.8]) { const bar = box(0.13, 0.025, 0.02, dark, 0, 0, -0.045); bar.rotation.z = r; x.add(bar); }
    eyes.push({ e, w, pupil, x });
  }
  const mouth = box(0.1, 0.03, 0.02, dark, 0, 0.12, -0.29); head.add(mouth);
  // floppy pompom on a two-joint stalk
  const stalk1 = pivot(0, 0.6, 0, head), stalk2 = pivot(0, 0.09, 0, stalk1);
  stalk1.add(box(0.035, 0.1, 0.035, white, 0, 0.045, 0)); stalk2.add(box(0.03, 0.09, 0.03, white, 0, 0.04, 0));
  stalk2.add(mesh(geo('pom', () => new THREE.IcosahedronGeometry(0.085, 1)), white, 0, 0.12, 0));
  const ring = mesh(geo('ring', () => new THREE.RingGeometry(0.55, 0.72, 24).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }), 0, 0.03, 0);
  g.add(ring);
  g.userData = { rig, hips, torso, neck, head, armL, armR, legL, legR, gun, pack, stalk1, stalk2, eyes, mouth, ring, glass };
  return g;
}

// ---- creatures. Ghosts float on a wavy skirt; monsters walk on legs. All primitives on pivots.
function eyePair(inner, s, y, z, spread, eyeM, big = 1) {
  const eyeG = geo('geye', () => new THREE.SphereGeometry(0.12, 8, 6));
  const shine = mat(0xffffff, { emissive: 0xffffff });
  const shG = geo('gshine', () => new THREE.SphereGeometry(0.035, 6, 4));
  const eL = mesh(eyeG, eyeM, -spread * s, y * s, z * s), eR = mesh(eyeG, eyeM, spread * s, y * s, z * s);
  eL.scale.set(s * big, s * 1.3 * big, s * 0.6); eR.scale.copy(eL.scale); inner.add(eL, eR);
  eL.add(mesh(shG, shine, 0.04, 0.05, -0.08)); eR.add(mesh(shG, shine, 0.04, 0.05, -0.08));
  return { eL, eR, eyeBase: eL.scale.y };
}
export function makeGhost(kind, def) {
  const g = new THREE.Group();
  const inner = new THREE.Group(); g.add(inner);
  const s = def.size;
  const m = new THREE.MeshLambertMaterial({ color: def.color, emissive: def.color, emissiveIntensity: 0.35, transparent: !def.ground, opacity: def.ground ? 1 : 0.9, flatShading: true });
  const eyeM = mat(0x1d1028);
  const legs = [], arms = [], tail = [];
  let face, skirt = null, mouth = null;
  if (!def.ground) {
    add(inner, mesh(geo('ghead', () => new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62)), m, 0, 0.1, 0), s * 1.1);
    skirt = add(inner, mesh(geo('gskirt', () => {
      const pts = [];
      for (let i = 0; i <= 6; i++) { const t = i / 6; pts.push(new THREE.Vector2(0.43 + 0.08 * Math.sin(t * Math.PI) + t * 0.08, 0.2 - t * 0.75)); }
      return new THREE.LatheGeometry(pts, 10);
    }), m), s * 1.1);
    for (const sx of [-1, 1]) { const a = pivot(sx * 0.42 * s, 0, -0.05 * s, inner); add(a, mesh(geo('gnub', () => new THREE.SphereGeometry(0.11, 6, 5)), m, sx * 0.08 * s, -0.04 * s, 0), s * 1.1, s * 0.8, s * 0.8); arms.push(a); }
    face = eyePair(inner, s, 0.18, -0.4, 0.16, eyeM);
    const blushM = mat(0xff7aa8, { emissive: 0x802040 }), blG = geo('gblush', () => new THREE.SphereGeometry(0.06, 6, 4));
    for (const sx of [-1, 1]) add(inner, mesh(blG, blushM, sx * 0.27 * s, 0.05 * s, -0.36 * s), s * 1.2, s * 0.6, s * 0.4);
    mouth = add(inner, mesh(geo('gmouth', () => new THREE.SphereGeometry(0.07, 8, 4)), eyeM, 0, -0.02 * s, -0.42 * s), s * 1.2, s * 0.8, s * 0.5);
  } else if (kind === 'imp') {
    // Snatch imp: a round orange gremlin with a curly tail and stubby legs
    add(inner, mesh(geo('impbody', () => new THREE.SphereGeometry(0.5, 10, 8)), m), s, s * 0.92, s);
    add(inner, mesh(geo('impbelly', () => new THREE.SphereGeometry(0.34, 8, 6)), mat(0xffc79a), 0, -0.08 * s, -0.22 * s), s, s * 0.9, s * 0.6);
    for (const sx of [-1, 1]) {
      const horn = add(inner, mesh(geo('imphorn', () => new THREE.ConeGeometry(0.07, 0.22, 5)), mat(0xfff0d0), sx * 0.2 * s, 0.45 * s, -0.05 * s), s); horn.rotation.z = -sx * 0.35;
      const leg = pivot(sx * 0.2 * s, -0.38 * s, 0, inner); leg.add(box(0.12 * s, 0.22 * s, 0.14 * s, m, 0, -0.1 * s, 0), box(0.16 * s, 0.07 * s, 0.22 * s, mat(0x5a2a1a), 0, -0.22 * s, -0.04 * s)); legs.push(leg);
      const arm = pivot(sx * 0.46 * s, -0.02 * s, -0.05 * s, inner); arm.add(box(0.09 * s, 0.26 * s, 0.09 * s, m, 0, -0.12 * s, 0)); arm.rotation.z = sx * 0.5; arms.push(arm);
    }
    let prev = pivot(0, -0.1 * s, 0.45 * s, inner);
    for (let i = 0; i < 3; i++) { prev.add(box(0.07 * s, 0.07 * s, 0.18 * s, m, 0, 0, 0.08 * s)); tail.push(prev); prev = pivot(0, 0, 0.17 * s, prev); }
    prev.add(mesh(geo('imptip', () => new THREE.ConeGeometry(0.08, 0.14, 4).rotateX(Math.PI / 2)), mat(0x5a2a1a), 0, 0, 0.05 * s));
    face = eyePair(inner, s, 0.12, -0.42, 0.15, eyeM, 1.15);
    inner.add(box(0.26 * s, 0.05 * s, 0.03 * s, eyeM, 0, -0.1 * s, -0.47 * s)); // grin
  } else if (kind === 'blob') {
    // Jelly blob: a see-through slime with a candy in its belly and eyes on stalks
    m.transparent = true; m.opacity = 0.82;
    add(inner, mesh(geo('blobbody', () => new THREE.SphereGeometry(0.5, 12, 8)), m), s * 1.05, s * 0.78, s * 1.05);
    add(inner, mesh(geo('blobdrip', () => new THREE.SphereGeometry(0.16, 8, 6)), m, 0.12 * s, 0.32 * s, 0.05 * s), s);
    add(inner, mesh(geo('blobcandy', () => new THREE.OctahedronGeometry(0.1, 0)), mat(0xff5aa8, { emissive: 0x601030 }), -0.08 * s, -0.05 * s, 0.05 * s), s);
    const white = mat(0xffffff), eyeG = geo('geye', () => new THREE.SphereGeometry(0.12, 8, 6));
    const eyesB = [];
    for (const sx of [-1, 1]) {
      const st = pivot(sx * 0.16 * s, 0.3 * s, -0.18 * s, inner); st.add(box(0.05 * s, 0.22 * s, 0.05 * s, m, 0, 0.1 * s, 0)); arms.push(st);
      const e = add(st, mesh(eyeG, white, 0, 0.24 * s, 0), s); e.add(mesh(geo('blobpup', () => new THREE.SphereGeometry(0.06, 6, 4)), eyeM, 0, 0, -0.08)); eyesB.push(e);
    }
    face = { eL: eyesB[0], eR: eyesB[1], eyeBase: s };
    inner.add(box(0.2 * s, 0.06 * s, 0.03 * s, eyeM, 0, 0.02 * s, -0.5 * s));
  } else {
    // Bellhop brute: a big indigo lug in a tiny bellhop cap, long dragging arms and an underbite
    add(inner, mesh(geo('brutebody', () => new THREE.DodecahedronGeometry(0.5, 0)), m, 0, 0.05 * s, 0), s, s * 0.95, s * 0.85);
    add(inner, mesh(geo('brutecap', () => new THREE.CylinderGeometry(0.16, 0.18, 0.16, 10)), mat(0xd23a4a), 0, 0.5 * s, -0.05 * s), s);
    inner.add(box(0.36 * s, 0.035 * s, 0.24 * s, mat(0xd23a4a), 0, 0.42 * s, -0.12 * s));
    inner.add(box(0.3 * s, 0.05 * s, 0.04 * s, eyeM, 0, 0.3 * s, -0.42 * s)); // one big brow
    for (const sx of [-1, 1]) inner.add(box(0.06 * s, 0.08 * s, 0.04 * s, mat(0xfff6e0), sx * 0.09 * s, -0.04 * s, -0.43 * s)); // fangs
    for (const sx of [-1, 1]) {
      const arm = pivot(sx * 0.46 * s, 0.22 * s, 0, inner); arm.add(box(0.16 * s, 0.55 * s, 0.16 * s, m, 0, -0.26 * s, 0));
      add(arm, mesh(geo('brutefist', () => new THREE.SphereGeometry(0.13, 8, 6)), mat(0x9aa4ff), 0, -0.56 * s, 0), s); arms.push(arm);
      const leg = pivot(sx * 0.18 * s, -0.36 * s, 0, inner); leg.add(box(0.16 * s, 0.16 * s, 0.18 * s, m, 0, -0.07 * s, 0)); legs.push(leg);
    }
    face = eyePair(inner, s, 0.18, -0.4, 0.12, eyeM, 0.8);
  }
  if (kind === 'horn' || kind === 'boss') {
    const hm = mat(kind === 'boss' ? 0x6b2fa0 : 0xff6f91), hg = geo('ghorn', () => new THREE.ConeGeometry(0.1, 0.35, 6));
    const hL = add(inner, mesh(hg, hm, -0.25 * s, 0.55 * s, 0), s), hR = add(inner, mesh(hg, hm, 0.25 * s, 0.55 * s, 0), s);
    hL.rotation.z = 0.4; hR.rotation.z = -0.4;
  }
  if (kind === 'boss') {
    const hat = pivot(0, 0.62 * s, 0, inner);
    hat.add(box(0.8 * s, 0.05 * s, 0.8 * s, mat(0x22182c), 0, 0, 0), box(0.5 * s, 0.45 * s, 0.5 * s, mat(0x22182c), 0, 0.22 * s, 0), box(0.52 * s, 0.08 * s, 0.52 * s, mat(0xc0304f), 0, 0.08 * s, 0));
    inner.add(box(0.25 * s, 0.12 * s, 0.05 * s, mat(0xc0304f), 0, -0.12 * s, -0.43 * s)); // bow tie
  }
  if (kind === 'gold') inner.add(mesh(geo('gcoin', () => new THREE.CylinderGeometry(0.15, 0.15, 0.04, 10).rotateX(Math.PI / 2)), mat(0xffe27a, { emissive: 0x7a5a00 }), 0, 0.2 * s, -0.46 * s));
  const stars = pivot(0, 0.6 * s, 0, inner); stars.visible = false;
  const starG = geo('star', () => new THREE.OctahedronGeometry(0.08, 0));
  for (let i = 0; i < 3; i++) stars.add(mesh(starG, mat(0xfff27a, { emissive: 0xaa9900 }), Math.cos(i * 2.1) * 0.4 * s, 0, Math.sin(i * 2.1) * 0.4 * s));
  g.userData = { inner, m, stars, eL: face.eL, eR: face.eR, eyeBase: face.eyeBase, mouth, legs, arms, tail, skirt, ground: !!def.ground, s, baseColor: new THREE.Color(def.color) };
  return g;
}

// ---- capture containers. The bagged creature rides inside and struggles; cracks show as it takes hits.
export function makeJar(kind, creature, def) {
  const g = new THREE.Group();
  const body = pivot(0, 0, 0, g); // tilts and jostles
  const tint = new THREE.Color(def.color).lerp(new THREE.Color(0xffffff), 0.55);
  const glassM = new THREE.MeshLambertMaterial({ color: tint, emissive: def.color, emissiveIntensity: 0.25, transparent: true, opacity: 0.42, depthWrite: false });
  const metal = mat(0xb8c0cc), dark = mat(0x2b2235), cracks = new THREE.Group();
  let fit;
  if (kind === 'crate') {
    fit = 0.7;
    const wood = mat(0x7a4a34), band = mat(0xffd34d, { emissive: 0x3a2a00 });
    body.add(box(1.0, 0.1, 1.0, wood, 0, -0.45, 0), box(1.0, 0.1, 1.0, wood, 0, 0.45, 0));
    for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [0.45, 0.45], [-0.45, 0.45]]) body.add(box(0.1, 0.9, 0.1, wood, x, 0, z));
    const bar = geo('cbar', () => new THREE.CylinderGeometry(0.025, 0.025, 0.8, 5));
    for (let i = 0; i < 4; i++) for (const t of [-0.22, 0, 0.22]) { const p = [[t, -0.47], [0.47, t], [t, 0.47], [-0.47, t]][i]; body.add(mesh(bar, metal, p[0], 0, p[1])); }
    body.add(box(1.04, 0.06, 0.12, band, 0, 0.45, 0), mesh(geo('seal', () => new THREE.SphereGeometry(0.09, 8, 6)), new THREE.MeshBasicMaterial({ color: 0x7dffb2 }), 0, 0.53, 0));
    for (let i = 0; i < 8; i++) { const holder = pivot(0, -0.25 + (i % 4) * 0.16, 0, cracks); holder.rotation.y = i * Math.PI / 2 + (i > 3 ? 0.3 : 0); const c = box(0.42, 0.04, 0.03, mat(0xf6e0b0), (i % 2 ? 0.18 : -0.15), 0, -0.52); c.rotation.z = 0.5 - (i % 3) * 0.45; holder.add(c); }
  } else {
    const big = kind === 'bigjar', r = big ? 0.3 : 0.22, h = big ? 0.62 : 0.46;
    fit = big ? 0.5 : 0.36;
    body.add(mesh(geo('jarglass' + big, () => new THREE.CylinderGeometry(r, r * 0.92, h, 12)), glassM));
    body.add(mesh(geo('jarlid' + big, () => new THREE.CylinderGeometry(r * 1.05, r * 1.05, 0.09, 12)), metal, 0, h / 2 + 0.04, 0));
    body.add(mesh(geo('jarbase' + big, () => new THREE.CylinderGeometry(r * 0.96, r, 0.06, 12)), metal, 0, -h / 2, 0));
    body.add(box(r * 0.9, 0.05, 0.05, dark, 0, h / 2 + 0.11, 0)); // handle
    body.add(box(r * 1.3, h * 0.22, 0.02, mat(0xfff3c4), 0, -h * 0.12, -r * 0.98)); // label
    // cracks: bright jagged lines spread around the glass, so they show from any side
    const crackM = mat(0xffffff, { emissive: 0xbfe8ff });
    for (let i = 0; i < 8; i++) {
      const a = i * 2.39, holder = pivot(0, -h * 0.28 + (i % 4) * h * 0.18, 0, cracks); holder.rotation.y = a;
      const c1 = box(r * 0.8, 0.022, 0.02, crackM, 0, 0, -r * 1.02); c1.rotation.z = 0.6 - (i % 3) * 0.55; holder.add(c1);
      const c2 = box(r * 0.45, 0.018, 0.02, crackM, r * 0.3, r * 0.12, -r * 1.02); c2.rotation.z = -0.9 + (i % 2) * 0.4; holder.add(c2);
    }
  }
  body.add(cracks);
  const inside = pivot(0, 0, 0, body);
  const mini = makeGhost(creature, def);
  mini.scale.setScalar(fit / (def.size * 1.25)); inside.add(mini);
  g.userData = { body, inside, mini, glassM, cracks };
  return g;
}

// ---- monster den: a purple cage the hunters pry open
export function makeCage() {
  const g = new THREE.Group();
  const pm = mat(0x9b4dff, { emissive: 0x3a1066 });
  g.add(box(1.3, 0.12, 1.3, pm, 0, 0.06, 0), box(1.3, 0.12, 1.3, pm, 0, 1.95, 0));
  const bar = geo('bar', () => new THREE.CylinderGeometry(0.035, 0.035, 1.85, 5));
  for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) {
    const t = -0.6 + (k / 3) * 1.2;
    const pos = [[t, -0.6], [0.6, t], [-t, 0.6], [-0.6, -t]][i];
    g.add(mesh(bar, pm, pos[0], 1.0, pos[1]));
  }
  return g;
}

// ---- first-person vacuum gun
export function makeViewGun(color) {
  const g = new THREE.Group();
  const c = mat(color), white = mat(0xf7f2ea), metal = mat(0xb8c0cc), dark = mat(0x2b2235);
  g.add(box(0.16, 0.16, 0.5, white, 0, 0, 0), box(0.17, 0.05, 0.5, c, 0, 0.09, 0), box(0.08, 0.16, 0.1, dark, 0, -0.13, 0.12));
  const noz = mesh(geo('vnoz', () => new THREE.CylinderGeometry(0.11, 0.06, 0.26, 10).rotateX(Math.PI / 2)), metal, 0, 0, -0.36); g.add(noz);
  const lens = mesh(geo('vlens', () => new THREE.CylinderGeometry(0.05, 0.05, 0.04, 10).rotateX(Math.PI / 2)), new THREE.MeshBasicMaterial({ color: 0xfff6c8 }), 0.0, 0.14, -0.2);
  g.add(box(0.08, 0.08, 0.2, dark, 0, 0.14, -0.12), lens);
  const tank = mesh(geo('vtank', () => new THREE.CylinderGeometry(0.07, 0.07, 0.2, 8).rotateZ(Math.PI / 2)), new THREE.MeshLambertMaterial({ color: 0x9ff7e0, emissive: 0x2a8f75, transparent: true, opacity: 0.9 }), 0.11, 0.02, 0.05);
  g.add(tank);
  g.userData = { noz, tank };
  return g;
}

// flashlight cone shown for other hunters (soft additive)
export function makeBeamCone(color = 0xfff3c0) {
  const g = geo('cone', () => { const c = new THREE.ConeGeometry(1.8, 9, 16, 1, true); c.translate(0, -4.5, 0); c.rotateX(Math.PI / 2); return c; });
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  return new THREE.Mesh(g, m);
}
