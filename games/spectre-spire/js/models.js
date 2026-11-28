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
let _haloTex = null;
function ghostHaloTex() {
  if (_haloTex) return _haloTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)');
  gr.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  _haloTex = new THREE.CanvasTexture(c);
  return _haloTex;
}
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
const BOX = () => geo('box', () => new THREE.BoxGeometry(1, 1, 1));
const box = (sx, sy, sz, m, x, y, z) => { const o = mesh(BOX(), m, x, y, z); o.scale.set(sx, sy, sz); return o; };
const pivot = (x, y, z, parent) => { const o = new THREE.Group(); o.position.set(x, y, z); if (parent) parent.add(o); return o; };
const add = (parent, o, sx, sy, sz) => { if (sx !== undefined) o.scale.set(sx, sy ?? sx, sz ?? sx); parent.add(o); return o; };

// ---- hunter: a chunky, slightly goofy toy figure in work overalls, built from rigid parts on joints.
// Legs and arms are two segments each (thigh/shin, upper/fore) so the view can plant feet and put
// both mitts on the vacuum with inverse kinematics. Nothing is ever deformed: only joints turn.
export const LEG = { hip: 0.56, thigh: 0.27, shin: 0.26, foot: 0.05, spread: 0.13 };
export const ARM = { upper: 0.23, fore: 0.22, sx: 0.33, sy: 0.5 };
export function makeHunter(color) {
  const g = new THREE.Group();
  const c = mat(color), dark = mat(0x26222a), skin = mat(0xe9c3a0), white = mat(0xd9d2c4), metal = mat(0x8c939c), boot = mat(0x2a1e18), grime = mat(0x4a463e);
  const rig = pivot(0, 0, 0, g);                 // whole-body fall and get-up turns around the feet
  const hips = pivot(0, LEG.hip, 0, rig);        // weight shift: hips slide over the planted foot
  const legs = [];
  for (const sx of [-1, 1]) {
    const thigh = pivot(sx * LEG.spread, 0, 0, hips);
    thigh.add(box(0.17, LEG.thigh, 0.19, dark, 0, -LEG.thigh / 2, 0));
    const shin = pivot(0, -LEG.thigh, 0, thigh);
    shin.add(mesh(geo('knee', () => new THREE.SphereGeometry(0.09, 8, 6)), dark), box(0.15, LEG.shin, 0.17, dark, 0, -LEG.shin / 2, 0));
    const foot = pivot(0, -LEG.shin, 0, shin);
    foot.add(box(0.21, 0.1, 0.32, boot, 0, -0.01, -0.05), box(0.22, 0.03, 0.33, grime, 0, -0.06, -0.05));
    thigh.rotation.order = shin.rotation.order = 'YXZ';
    legs.push({ thigh, shin, foot, sx });
  }
  const torso = pivot(0, 0, 0, hips);
  torso.add(mesh(geo('torso3', () => new THREE.CylinderGeometry(0.26, 0.3, 0.56, 10)), c, 0, 0.3, 0));
  torso.add(box(0.5, 0.26, 0.05, white, 0, 0.36, -0.27)); // overall bib
  torso.add(box(0.58, 0.08, 0.5, dark, 0, 0.06, 0)); // belt
  const pack = pivot(0, 0.36, 0.28, torso);
  pack.add(mesh(geo('tank', () => new THREE.CylinderGeometry(0.15, 0.15, 0.52, 8)), metal, -0.09, 0, 0), mesh(geo('tank'), metal, 0.11, 0, 0));
  pack.add(box(0.46, 0.1, 0.28, grime, 0, 0.28, 0));
  const glass = mesh(geo('tankglass', () => new THREE.SphereGeometry(0.11, 8, 6)), new THREE.MeshLambertMaterial({ color: 0x9ff7e0, emissive: 0x3fbf9f, flatShading: true }), 0, 0.37, 0); pack.add(glass);
  // arms: shoulder -> elbow -> mitt
  const arms = [];
  for (const sx of [-1, 1]) {
    const upper = pivot(sx * ARM.sx, ARM.sy, 0, torso);
    upper.add(mesh(geo('shoulder', () => new THREE.SphereGeometry(0.1, 8, 6)), c), box(0.13, ARM.upper, 0.13, c, 0, -ARM.upper / 2, 0));
    const fore = pivot(0, -ARM.upper, 0, upper);
    fore.add(box(0.12, ARM.fore, 0.12, c, 0, -ARM.fore / 2, 0), mesh(geo('mitt', () => new THREE.SphereGeometry(0.1, 8, 6)), white, 0, -ARM.fore - 0.03, 0));
    arms.push({ upper, fore, sx });
  }
  // the vacuum is held in front of the chest; both mitts are pinned to it by IK
  const gun = pivot(0.1, 0.36, -0.22, torso);
  gun.add(box(0.16, 0.16, 0.5, white, 0, 0, -0.12), box(0.18, 0.05, 0.5, c, 0, 0.09, -0.12));
  gun.add(mesh(geo('nozzle', () => new THREE.CylinderGeometry(0.09, 0.055, 0.22, 8).rotateX(Math.PI / 2)), metal, 0, 0, -0.46));
  gun.add(box(0.07, 0.16, 0.09, dark, 0, -0.12, 0.06)); // grip
  const gripR = pivot(0, -0.17, 0.06, gun), gripL = pivot(0, -0.06, -0.3, gun); // where the mitts go
  const neck = pivot(0, 0.6, 0, torso);
  const head = pivot(0, 0, 0, neck);
  head.add(mesh(geo('head2', () => new THREE.SphereGeometry(0.31, 12, 10)), skin, 0, 0.26, 0));
  head.add(mesh(geo('beanie', () => new THREE.SphereGeometry(0.33, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.42)), c, 0, 0.29, 0));
  head.add(mesh(geo('beanieband', () => new THREE.CylinderGeometry(0.315, 0.315, 0.08, 12)), grime, 0, 0.36, 0));
  // headlamp on the beanie band: the only light most rooms ever get
  head.add(box(0.12, 0.08, 0.06, dark, 0, 0.37, -0.31));
  const lamp = mesh(geo('hlamp', () => new THREE.CylinderGeometry(0.035, 0.035, 0.03, 10).rotateX(Math.PI / 2)), new THREE.MeshBasicMaterial({ color: 0xfff1c8 }), 0, 0.37, -0.345); head.add(lamp);
  head.add(mesh(geo('nose', () => new THREE.SphereGeometry(0.05, 6, 4)), mat(0xd99a7c), 0, 0.2, -0.31));
  const eyeW = geo('eyeW', () => new THREE.SphereGeometry(0.075, 8, 6)), pupG = geo('pup', () => new THREE.SphereGeometry(0.038, 6, 4));
  const eyes = [];
  for (const sx of [-1, 1]) {
    const e = pivot(sx * 0.11, 0.27, -0.27, head);
    const w = add(e, mesh(eyeW, mat(0xf2ede4)), 1, 1.25, 0.55);
    const pupil = mesh(pupG, dark, 0, 0, -0.04); e.add(pupil);
    const x = new THREE.Group(); x.visible = false; e.add(x);
    for (const r of [0.8, -0.8]) { const bar = box(0.13, 0.025, 0.02, dark, 0, 0, -0.045); bar.rotation.z = r; x.add(bar); }
    eyes.push({ e, w, pupil, x });
  }
  const jaw = pivot(0, 0.14, -0.2, head); // the mouth drops open on a hinge
  const mouth = box(0.1, 0.03, 0.02, dark, 0, -0.01, -0.09); jaw.add(mouth);
  const stalk1 = pivot(0, 0.6, 0, head), stalk2 = pivot(0, 0.09, 0, stalk1);
  stalk1.add(box(0.035, 0.1, 0.035, white, 0, 0.045, 0)); stalk2.add(box(0.03, 0.09, 0.03, white, 0, 0.04, 0));
  stalk2.add(mesh(geo('pom', () => new THREE.IcosahedronGeometry(0.085, 1)), white, 0, 0.12, 0));
  const ring = mesh(geo('ring', () => new THREE.RingGeometry(0.45, 0.55, 24).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthWrite: false }), 0, 0.03, 0);
  g.add(ring);
  g.userData = { rig, hips, torso, neck, head, legs, arms, gun, gripR, gripL, pack, stalk1, stalk2, eyes, jaw, mouth, ring, glass, lamp };
  return g;
}

// ---- a fallen hunter's head: the beanie head rolls loose with X eyes and a faint glow so friends can find it
export function makeHead(color) {
  const g = new THREE.Group();
  const body = pivot(0, 0, 0, g);
  const c = mat(color), dark = mat(0x26222a);
  body.add(mesh(geo('head2'), mat(0xe9c3a0), 0, 0, 0));
  body.add(mesh(geo('beanie'), c, 0, 0.03, 0));
  body.add(mesh(geo('beanieband'), mat(0x4a463e), 0, 0.1, 0));
  for (const sx of [-1, 1]) for (const r of [0.8, -0.8]) { const bar = box(0.12, 0.025, 0.02, dark, sx * 0.11, 0.02, -0.3); bar.rotation.z = r; body.add(bar); }
  const halo = mesh(geo('halo', () => new THREE.RingGeometry(0.42, 0.5, 24).rotateX(-Math.PI / 2)), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }), 0, -0.22, 0);
  g.add(halo);
  body.scale.setScalar(0.8);
  g.userData = { body, halo };
  return g;
}

// ---- creatures. Ghosts float on a wavy skirt; monsters walk on legs. All primitives on pivots.
function eyePair(inner, s, y, z, spread, eyeM, big = 1) {
  const eyeG = geo('geye', () => new THREE.SphereGeometry(0.12, 8, 6));
  const shine = mat(0xffffff, { emissive: 0xffffff });
  const shG = geo('gshine', () => new THREE.SphereGeometry(0.035, 6, 4));
  const eL = mesh(eyeG, eyeM, -spread * s, y * s, z * s), eR = mesh(eyeG, eyeM, spread * s, y * s, z * s);
  eL.scale.set(s * big, s * 1.3 * big, s * 0.6); eR.scale.copy(eL.scale); inner.add(eL, eR);
  const pupM = mat(0x140c10), puG = geo('gpup', () => new THREE.SphereGeometry(0.05, 6, 4));
  eL.add(mesh(puG, pupM, 0, -0.01, -0.09)); eR.add(mesh(puG, pupM, 0, -0.01, -0.09));
  eL.add(mesh(shG, shine, 0.04, 0.05, -0.08)); eR.add(mesh(shG, shine, 0.04, 0.05, -0.08));
  return { eL, eR, eyeBase: eL.scale.y };
}
export function makeGhost(kind, def) {
  const g = new THREE.Group();
  const inner = new THREE.Group(); g.add(inner);
  const s = def.size;
  // self-lit bodies: they stay grimy, but a glow and rim keep them readable in the dark without lighting the room
  const body = new THREE.Color(def.color).lerp(new THREE.Color(0x2a2620), def.ground ? 0.28 : 0.1);
  const m = new THREE.MeshLambertMaterial({ color: body, emissive: def.color, emissiveIntensity: def.ground ? 0.16 : 0.42, transparent: !def.ground, opacity: def.ground ? 1 : 0.92, flatShading: true });
  const eyeM = def.dmg > 0 ? mat(0xfff6c8, { emissive: 0xffc060, emissiveIntensity: 2.4 }) : mat(0xf4fffb, { emissive: 0xb8ffe8, emissiveIntensity: 2.2 });
  const darkM = mat(0x140c10);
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
    mouth = add(inner, mesh(geo('gmouth', () => new THREE.SphereGeometry(0.07, 8, 4)), darkM, 0, -0.02 * s, -0.42 * s), s * 1.2, s * 0.8, s * 0.5);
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
    inner.add(box(0.26 * s, 0.05 * s, 0.03 * s, darkM, 0, -0.1 * s, -0.47 * s)); // grin
  } else if (kind === 'blob') {
    // Jelly blob: a see-through slime with a candy in its belly and eyes on stalks
    m.transparent = true; m.opacity = 0.82;
    add(inner, mesh(geo('blobbody', () => new THREE.SphereGeometry(0.5, 12, 8)), m), s * 1.05, s * 0.78, s * 1.05);
    add(inner, mesh(geo('blobdrip', () => new THREE.SphereGeometry(0.16, 8, 6)), m, 0.12 * s, 0.32 * s, 0.05 * s), s);
    add(inner, mesh(geo('blobcandy', () => new THREE.OctahedronGeometry(0.1, 0)), mat(0xff5aa8, { emissive: 0x601030 }), -0.08 * s, -0.05 * s, 0.05 * s), s);
    const white = eyeM, eyeG = geo('geye', () => new THREE.SphereGeometry(0.12, 8, 6));
    const eyesB = [];
    for (const sx of [-1, 1]) {
      const st = pivot(sx * 0.16 * s, 0.3 * s, -0.18 * s, inner); st.add(box(0.05 * s, 0.22 * s, 0.05 * s, m, 0, 0.1 * s, 0)); arms.push(st);
      const e = add(st, mesh(eyeG, white, 0, 0.24 * s, 0), s); e.add(mesh(geo('blobpup', () => new THREE.SphereGeometry(0.06, 6, 4)), darkM, 0, 0, -0.08)); eyesB.push(e);
    }
    face = { eL: eyesB[0], eR: eyesB[1], eyeBase: s };
    inner.add(box(0.2 * s, 0.06 * s, 0.03 * s, darkM, 0, 0.02 * s, -0.5 * s));
  } else {
    // Bellhop brute: a big indigo lug in a tiny bellhop cap, long dragging arms and an underbite
    add(inner, mesh(geo('brutebody', () => new THREE.DodecahedronGeometry(0.5, 0)), m, 0, 0.05 * s, 0), s, s * 0.95, s * 0.85);
    add(inner, mesh(geo('brutecap', () => new THREE.CylinderGeometry(0.16, 0.18, 0.16, 10)), mat(0xd23a4a), 0, 0.5 * s, -0.05 * s), s);
    inner.add(box(0.36 * s, 0.035 * s, 0.24 * s, mat(0xd23a4a), 0, 0.42 * s, -0.12 * s));
    inner.add(box(0.3 * s, 0.05 * s, 0.04 * s, darkM, 0, 0.3 * s, -0.42 * s)); // one big brow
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
  const rimM = new THREE.MeshBasicMaterial({
    color: def.color, transparent: true, opacity: def.ground ? 0.16 : 0.3,
    side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false, fog: true,
  });
  const rim = add(inner, mesh(geo('grim', () => new THREE.SphereGeometry(0.62, 12, 8)), rimM, 0, (def.ground ? 0.06 : 0.12) * s, 0), s * (def.ground ? 1.2 : 1.38));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: ghostHaloTex(), color: def.color, transparent: true, opacity: def.ground ? 0.22 : 0.38,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: true,
  }));
  halo.scale.set(s * 2.4, s * 2.6, 1);
  halo.position.y = (def.ground ? 0.25 : 0.4) * s;
  inner.add(halo);
  g.userData = { kind, inner, m, eyeM, stars, eL: face.eL, eR: face.eR, eyeBase: face.eyeBase, mouth, legs, arms, tail, skirt, ground: !!def.ground, s, baseColor: new THREE.Color(def.color), rim, halo };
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


// moving doors, drawers and lids for closets and cabinets. Body stays in the static floor mesh.
export function makeOpenable(def) {
  const root = new THREE.Group();
  root.position.set(def.x, 0, def.z);
  root.rotation.y = (def.rot & 3) * Math.PI / 2;
  const pivots = [];
  for (const d of def.doors || []) {
    const p = new THREE.Group();
    p.position.set(d.hx, d.hy, d.hz);
    p.userData.z0 = d.hz;
    const col = d.color;
    const panel = new THREE.Mesh(BOX(), new THREE.MeshLambertMaterial({ color: col, flatShading: true }));
    panel.position.set(d.ox || 0, d.oy || 0, d.oz || 0);
    panel.scale.set(d.sx, d.sy, d.sz);
    p.add(panel);
    if (d.handle) {
      const h = d.handle;
      const kn = new THREE.Mesh(BOX(), new THREE.MeshLambertMaterial({ color: h.color, flatShading: true, emissive: h.color, emissiveIntensity: 0.12 }));
      kn.position.set(h.x, h.y, h.z);
      kn.scale.set(h.sx, h.sy, h.sz);
      p.add(kn);
    }
    root.add(p);
    pivots.push({ g: p, typ: d.typ || 'swing', swing: d.swing || 0, slide: d.slide || 0 });
  }
  root.userData = { pivots, def };
  return root;
}
