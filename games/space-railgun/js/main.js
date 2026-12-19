// Railgun space combat demo — recreates Jan Orszulik reel DgaDHXsp6_0
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const Q = new URLSearchParams(location.search);
const DPR = Math.min(window.devicePixelRatio || 1, 2);

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.NoToneMapping; // reel colors are flat/dark navy; ACES crushed the background to near-black
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.insertBefore(renderer.domElement, document.getElementById('ui'));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x061826);
const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.5, 600);
const CAM_ELEV = THREE.MathUtils.degToRad(74);
const camTarget = new THREE.Vector3();

// ---------------------------------------------------------------- lights
scene.add(new THREE.HemisphereLight(0x9fc4d8, 0x0a1a26, 0.9));
const key = new THREE.DirectionalLight(0xfff1dc, 2.2);
key.position.set(-30, 50, -25);
scene.add(key);
const fill = new THREE.DirectionalLight(0x4f8fb0, 0.6);
fill.position.set(30, 20, 30);
scene.add(fill);

// ---------------------------------------------------------------- textures
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const glowTex = canvasTex(128, 128, (g, w, h) => {
  const r = g.createRadialGradient(w/2, h/2, 0, w/2, h/2, w/2);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.2, 'rgba(255,255,255,0.7)');
  r.addColorStop(0.5, 'rgba(255,255,255,0.18)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
});
const smokeTex = canvasTex(128, 128, (g, w, h) => {
  const r = g.createRadialGradient(w/2, h/2, 0, w/2, h/2, w/2);
  r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, h);
  // lumpy edge
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 20;
    const rr = g.createRadialGradient(w/2 + Math.cos(a)*d, h/2 + Math.sin(a)*d, 0, w/2 + Math.cos(a)*d, h/2 + Math.sin(a)*d, 18);
    rr.addColorStop(0, 'rgba(0,0,0,0.6)'); rr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rr; g.fillRect(0, 0, w, h);
  }
});
function spaceTexture() {
  const S = 1024;
  return canvasTex(S, S, (g) => {
    g.fillStyle = '#071b29'; g.fillRect(0, 0, S, S);
    // nebula variation
    for (let i = 0; i < 26; i++) {
      const x = Math.random()*S, y = Math.random()*S, r = 120 + Math.random()*260;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      const light = Math.random() < 0.5;
      gr.addColorStop(0, light ? 'rgba(40,72,90,0.30)' : 'rgba(2,10,18,0.40)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, S, S);
    }
    // faint hex grid
    const hr = 26, hw = Math.sqrt(3) * hr;
    g.strokeStyle = 'rgba(120,180,205,0.012)'; g.lineWidth = 1.0;
    for (let row = -1; row < S / (1.5*hr) + 2; row++) {
      for (let col = -1; col < S / hw + 2; col++) {
        const cx = col * hw + (row % 2 ? hw/2 : 0), cy = row * 1.5 * hr;
        g.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = Math.PI/180 * (60*k - 30);
          const x = cx + hr * Math.cos(a), y = cy + hr * Math.sin(a);
          k ? g.lineTo(x, y) : g.moveTo(x, y);
        }
        g.closePath(); g.stroke();
      }
    }
    // stars
    for (let i = 0; i < 900; i++) {
      const x = Math.random()*S, y = Math.random()*S, b = Math.random();
      g.fillStyle = 'rgba(200,225,240,' + (0.08 + b*0.35).toFixed(3) + ')';
      const s = b > 0.92 ? 2 : 1; g.fillRect(x, y, s, s);
    }
    for (let i = 0; i < 30; i++) {
      const x = Math.random()*S, y = Math.random()*S;
      const gr = g.createRadialGradient(x, y, 0, x, y, 5);
      gr.addColorStop(0, 'rgba(220,240,255,0.9)'); gr.addColorStop(1, 'rgba(220,240,255,0)');
      g.fillStyle = gr; g.fillRect(x-5, y-5, 10, 10);
    }
  });
}
const spaceTex = spaceTexture();
spaceTex.wrapS = spaceTex.wrapT = THREE.RepeatWrapping; spaceTex.repeat.set(11, 11);
spaceTex.anisotropy = 4;
const spacePlane = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshBasicMaterial({ map: spaceTex }));
spacePlane.rotation.x = -Math.PI/2; spacePlane.position.y = -1.2;
scene.add(spacePlane);

// ---------------------------------------------------------------- asteroids
function noise3(x, y, z) {
  return Math.sin(x*1.7 + y*0.9) * Math.cos(y*1.3 - z*1.1) * 0.5 + Math.sin(z*2.9 + x*1.9) * 0.3 + Math.sin(x*5.1 - y*4.3 + z*3.7) * 0.15 + Math.sin(y*8.3 + z*7.1) * 0.06;
}
const ROCK_LIGHT = new THREE.Vector3(-0.55, 0.7, -0.35).normalize();
function makeAsteroid(radius, seed, detail = 4) {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    // flat facets: quantize displacement per face using face centroid
    const d = 1 + noise3(n.x*1.3 + seed, n.y*1.3 + seed*2, n.z*1.3) * 0.22;
    const flat = 0.86 + 0.14 * Math.abs(n.y); // slightly squashed
    v.multiplyScalar(d); v.y *= flat;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  // face colors: grey-tan rock, lighter tops
  const colors = new Float32Array(p.count * 3);
  const base = new THREE.Color(0x6e6356), light = new THREE.Color(0xaa9a80), dark = new THREE.Color(0x242220);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nrm = new THREE.Vector3();
  for (let f = 0; f < p.count; f += 3) {
    a.fromBufferAttribute(p, f); b.fromBufferAttribute(p, f+1); c.fromBufferAttribute(p, f+2);
    nrm.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
    const cen = a.clone().add(b).add(c).multiplyScalar(1/3);
    const t = Math.max(0, nrm.dot(ROCK_LIGHT)) * 0.85 + 0.1;
    // rock detail: broad tonal patches + fine speckle + occasional dark crater pits
    const broad = noise3(cen.x*0.35 + seed, cen.y*0.35, cen.z*0.35) * 0.5 + 0.5;
    const fine = noise3(cen.x*2.3 - seed, cen.y*2.3, cen.z*2.3 + seed) * 0.5 + 0.5;
    const pit = noise3(cen.x*0.9 + 7.1, cen.y*0.9 - 3.3, cen.z*0.9 + seed) ;
    let k2 = t * (0.45 + 0.45 * broad) + (fine - 0.5) * 0.28;
    if (pit > 0.42) k2 *= 0.55;
    k2 = Math.max(0, Math.min(1, k2));
    const col = dark.clone().lerp(base, Math.min(1, 0.35 + k2)).lerp(light, k2 * k2);
    for (let k = 0; k < 3; k++) { colors[(f+k)*3] = col.r; colors[(f+k)*3+1] = col.g; colors[(f+k)*3+2] = col.b; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0.0 }));
  return m;
}
const asteroids = [];
function addAsteroid(x, z, r, seed) {
  const a = makeAsteroid(r, seed);
  a.position.set(x, r * 0.25, z);
  a.rotation.set(Math.random(), Math.random()*6, Math.random());
  scene.add(a);
  asteroids.push({ mesh: a, x, z, r: r * 1.05, spin: (Math.random()-0.5) * 0.05 });
  return a;
}
addAsteroid(-12, -31, 8, 1.3);
addAsteroid(-52, -8, 7, 4.1);
addAsteroid(44, -52, 8, 2.7);
addAsteroid(56, 30, 9, 5.5);
addAsteroid(-40, 48, 6.5, 3.3);
addAsteroid(20, 62, 7.5, 6.2);
// dust haze near big asteroid
{
  const haze = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: 0x8a8f8a, transparent: true, opacity: 0.22, depthWrite: false }));
  haze.scale.set(34, 26, 1); haze.position.set(-9, 1, -30); scene.add(haze);
}

// ---------------------------------------------------------------- nebula / smoke wisps (soft grey-blue, slow parallax)
const wispTex = canvasTex(256, 256, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  let sd = 7;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  // elongated soft blobs strung along a diagonal, lumpy
  for (let i = 0; i < 46; i++) {
    const t = i / 45;
    const cx = w * (0.12 + 0.76 * t) + (rnd() - 0.5) * 50;
    const cy = h * (0.85 - 0.7 * t) + (rnd() - 0.5) * 60 + Math.sin(t * 7) * 18;
    const r = 26 + rnd() * 42;
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    gr.addColorStop(0, 'rgba(255,255,255,' + (0.10 + rnd() * 0.12).toFixed(3) + ')');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.05)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }
  // fade to zero alpha at the quad border so no edges show
  const img = g.getImageData(0, 0, w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x - w/2) / (w/2), dy = (y - h/2) / (h/2);
    const d = Math.sqrt(dx*dx + dy*dy);
    const f = Math.max(0, Math.min(1, (1 - d) / 0.35));
    img.data[(y*w+x)*4+3] = Math.round(img.data[(y*w+x)*4+3] * f * f);
  }
  g.putImageData(img, 0, 0);
});
const wisps = [];
function addWisp(color, opacity, w, h, ox, oz, par, drift, rot) {
  const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: wispTex, color, transparent: true, opacity, depthWrite: false, depthTest: false, rotation: rot }));
  m.scale.set(w, h, 1); m.renderOrder = -5;
  scene.add(m);
  wisps.push({ m, ox, oz, par, drift, t: Math.random() * 10 });
}
addWisp(0x8ea6b8, 0.20, 70, 46, -6, -14, 0.25, 0.35, 0.3);
addWisp(0x6f8a9e, 0.16, 90, 52, 14, 10, 0.4, -0.25, -0.5);
addWisp(0xa3b4bf, 0.13, 60, 40, 4, -34, 0.15, 0.2, 0.9);
function updateWisps(dt) {
  for (const w of wisps) {
    w.t += dt;
    w.m.position.set(
      w.ox + camTarget.x * (1 - w.par) + Math.sin(w.t * 0.07) * 6 + Math.sin(w.t * 0.03) * w.drift * 12,
      -0.6,
      w.oz + camTarget.z * (1 - w.par) + Math.cos(w.t * 0.05) * 4);
  }
}

// ---------------------------------------------------------------- ship models
const mats = {
  hull: new THREE.MeshStandardMaterial({ color: 0x7f9aa1, metalness: 0.35, roughness: 0.45, flatShading: true }),
  hullDark: new THREE.MeshStandardMaterial({ color: 0x33484f, metalness: 0.4, roughness: 0.5, flatShading: true }),
  hullTeal: new THREE.MeshStandardMaterial({ color: 0x2c545d, metalness: 0.4, roughness: 0.45, flatShading: true }),
  glass: new THREE.MeshStandardMaterial({ color: 0x1d3a48, metalness: 0.8, roughness: 0.15, emissive: 0x0a2a38 }),
  eHull: new THREE.MeshStandardMaterial({ color: 0x5c342c, metalness: 0.45, roughness: 0.5, flatShading: true }),
  eHullDark: new THREE.MeshStandardMaterial({ color: 0x2c1c1a, metalness: 0.5, roughness: 0.55, flatShading: true }),
  eRed: new THREE.MeshStandardMaterial({ color: 0x8e2f26, metalness: 0.3, roughness: 0.5, flatShading: true, emissive: 0x2a0806 }),
};
// prism from a top-view polygon (x,z) extruded vertically with a taper on top
function prism(poly, hBottom, hTop, scaleTop = 1, mat) {
  const shape = new THREE.Shape();
  poly.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: hTop - hBottom, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 1 });
  g.rotateX(-Math.PI/2);
  g.translate(0, hBottom, 0);
  if (scaleTop !== 1) {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      if (y > hBottom + (hTop - hBottom) * 0.6) { p.setX(i, p.getX(i) * scaleTop); p.setZ(i, p.getZ(i) * scaleTop); }
    }
    g.computeVertexNormals();
  }
  return new THREE.Mesh(g, mat);
}
function glowSprite(color, size, opacity = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.set(size, size, 1); return s;
}
function makePlayerShip() {
  const g = new THREE.Group();
  const M = {}; for (const k of ['hull','hullDark','hullTeal','glass']) M[k] = mats[k].clone();
  M.panel = new THREE.MeshStandardMaterial({ color: 0x64828a, metalness: 0.4, roughness: 0.5, flatShading: true });
  M.line = new THREE.MeshStandardMaterial({ color: 0x1c2f35, metalness: 0.3, roughness: 0.6, flatShading: true });
  // slim pointed fuselage (nose -z)
  const fuse = prism([[0,-3.9],[0.2,-2.7],[0.34,-1.2],[0.42,0.4],[0.46,1.8],[0.38,2.5],[-0.38,2.5],[-0.46,1.8],[-0.42,0.4],[-0.34,-1.2],[-0.2,-2.7]], -0.2, 0.38, 0.72, M.hull);
  g.add(fuse);
  // raised spine + canopy
  const spine = prism([[0,-3.0],[0.13,-1.8],[0.17,1.0],[0.14,2.2],[-0.14,2.2],[-0.17,1.0],[-0.13,-1.8]], 0.36, 0.6, 0.6, M.panel);
  g.add(spine);
  const cockpit = prism([[0,-2.1],[0.13,-1.5],[0.14,-0.6],[0,-0.25],[-0.14,-0.6],[-0.13,-1.5]], 0.56, 0.78, 0.55, M.glass);
  g.add(cockpit);
  // nose panel lines
  for (const z of [-2.6, -2.2]) { const ln = prism([[-0.2,z],[0.2,z],[0.2,z+0.05],[-0.2,z+0.05]], 0.37, 0.4, 1, M.line); g.add(ln); }
  for (const s of [-1, 1]) {
    // long thin swept wings
    const wing = prism([[s*0.38,-0.9],[s*2.35,1.35],[s*2.42,1.62],[s*1.5,1.62],[s*0.42,1.25]], -0.08, 0.06, 1, M.hull);
    g.add(wing);
    // wing panel stripe + leading edge line
    const st = prism([[s*0.8,0.0],[s*2.2,1.38],[s*2.22,1.5],[s*0.8,0.2]], 0.06, 0.085, 1, M.hullTeal);
    g.add(st);
    const pl = prism([[s*1.0,0.55],[s*1.9,1.45],[s*1.9,1.52],[s*1.0,0.66]], 0.06, 0.08, 1, M.line);
    g.add(pl);
    // small canard near the nose
    const can = prism([[s*0.26,-2.3],[s*0.95,-1.75],[s*0.95,-1.6],[s*0.28,-1.85]], -0.04, 0.04, 1, M.panel);
    g.add(can);
    // slim engine nacelles
    const pod = prism([[s*0.3,0.9],[s*0.66,0.85],[s*0.68,2.6],[s*0.3,2.65]], -0.22, 0.36, 0.8, M.hullDark);
    g.add(pod);
    const fin = prism([[s*0.46,1.5],[s*0.52,1.5],[s*0.53,2.55],[s*0.45,2.55]], 0.36, 0.85, 0.7, M.hullTeal);
    g.add(fin);
    const eg = glowSprite(0x5fe8ff, 0.85, 0.95); eg.position.set(s*0.49, 0.08, 2.75); g.add(eg);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.6, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x8ff4ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    fl.rotation.x = -Math.PI/2; fl.position.set(s*0.49, 0.08, 3.35); g.add(fl);
    g.userData.flames = g.userData.flames || []; g.userData.flames.push(fl);
    const eg2 = glowSprite(0xffffff, 0.4, 0.9); eg2.position.set(s*0.49, 0.08, 2.68); g.add(eg2);
    g.userData.engines = g.userData.engines || []; g.userData.engines.push(eg);
    const tip = glowSprite(s < 0 ? 0xff4040 : 0x40ff80, 0.3, 0.9); tip.position.set(s*2.38, 0.05, 1.5); g.add(tip);
  }
  // nose rail
  const rail = prism([[-0.05,-4.4],[0.05,-4.4],[0.07,-3.4],[-0.07,-3.4]], 0.0, 0.12, 1, M.hullDark);
  g.add(rail);
  const muzzle = glowSprite(0x66c8ff, 0.1, 0); muzzle.position.set(0, 0.1, -4.4); g.add(muzzle);
  const noseGlow = glowSprite(0x4fb8ff, 0.9, 0.85); noseGlow.position.set(0, 0.2, -3.95); noseGlow.material.depthTest = false; g.add(noseGlow);
  g.userData.muzzle = muzzle;
  g.scale.setScalar(1.3);
  return g;
}
function makeEnemyShip() {
  const g = new THREE.Group();
  const M = {}; for (const k of ['eHull','eHullDark','eRed']) M[k] = mats[k].clone();
  M.eLine = new THREE.MeshStandardMaterial({ color: 0x1e1212, metalness: 0.3, roughness: 0.6, flatShading: true });
  M.eLight = new THREE.MeshStandardMaterial({ color: 0x74463a, metalness: 0.4, roughness: 0.5, flatShading: true });
  // narrow dagger hull, long pointed nose
  const fuse = prism([[0,-3.1],[0.22,-1.9],[0.36,-0.6],[0.42,0.9],[0.36,1.8],[-0.36,1.8],[-0.42,0.9],[-0.36,-0.6],[-0.22,-1.9]], -0.18, 0.34, 0.7, M.eHull);
  g.add(fuse);
  const top = prism([[0,-2.2],[0.15,-1.0],[0.18,1.3],[-0.18,1.3],[-0.15,-1.0]], 0.32, 0.56, 0.6, M.eLight);
  g.add(top);
  const cock = prism([[0,-1.7],[0.12,-1.25],[0.12,-0.6],[-0.12,-0.6],[-0.12,-1.25]], 0.54, 0.7, 0.6, M.eRed);
  g.add(cock);
  for (const z of [-0.2, 0.4]) { const ln = prism([[-0.36,z],[0.36,z],[0.36,z+0.05],[-0.36,z+0.05]], 0.33, 0.36, 1, M.eLine); g.add(ln); }
  for (const s of [-1, 1]) {
    // forward-swept blade wings: distinct from the player's swept-back wings
    const wing = prism([[s*0.36,0.9],[s*1.55,0.2],[s*2.25,-1.25],[s*2.3,-0.9],[s*1.75,0.55],[s*0.4,1.45]], -0.07, 0.06, 1, M.eHull);
    g.add(wing);
    const stripe = prism([[s*2.05,-1.1],[s*2.26,-1.22],[s*2.3,-0.95],[s*2.1,-0.85]], 0.06, 0.09, 1, M.eRed);
    g.add(stripe);
    const wl = prism([[s*0.7,0.85],[s*1.6,0.35],[s*1.62,0.42],[s*0.72,0.93]], 0.06, 0.085, 1, M.eLine);
    g.add(wl);
    // small tail fins
    const tf = prism([[s*0.3,1.2],[s*0.85,1.75],[s*0.8,1.95],[s*0.3,1.7]], 0.3, 0.62, 0.8, M.eHullDark);
    g.add(tf);
    const eg = glowSprite(0xff5a3a, 0.7, 0.95); eg.position.set(s*0.2, 0.08, 1.95); g.add(eg);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.15, 1.1, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xff7a4a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    fl.rotation.x = -Math.PI/2; fl.position.set(s*0.2, 0.08, 2.35); g.add(fl);
    g.userData.flames = g.userData.flames || []; g.userData.flames.push(fl);
    g.userData.engines = g.userData.engines || []; g.userData.engines.push(eg);
  }
  g.scale.setScalar(1.2);
  const redNose = glowSprite(0xff3030, 0.45, 0.6); redNose.position.set(0, 0.3, -3.0); g.add(redNose);
  return g;
}

// ---------------------------------------------------------------- helpers
const UP = new THREE.Vector3(0, 1, 0);
function headingToDir(h, out = new THREE.Vector3()) { return out.set(Math.sin(h), 0, -Math.cos(h)); }
function dirToHeading(x, z) { return Math.atan2(x, -z); }
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI*2; while (d < -Math.PI) d += Math.PI*2; return d; }
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- state
const G = {
  state: 'title', time: 0, score: 0, wave: 0, kills: 0, best: +(localStorage.getItem('railgun_best') || 0),
  wrecks: [], shake: 0, slowmo: 1, pierceFlash: 0, pierceCount: 0, waveTimer: 0, enemies: [], bolts: [], ebolts: [], beams: [], particles: [], debris: [], floats: [],
  callout: null, calloutT: 0, msg: '', msgT: 0,
};
const player = {
  pos: new THREE.Vector3(0, 0, 0), vel: new THREE.Vector3(), heading: 0, bank: 0, prevHeading: 0,
  shield: 100, hull: 100, alive: true, radius: 1.6,
  charge: 0, charging: false, railCd: 0, blastCd: 0, subsystems: { SENSORS: 0, FRONT: 0, ENGINES: 0, WEAPONS: 0, SHIELDS: 0 },
  hitFlash: 0, invuln: 0,
};
const playerShip = makePlayerShip();
scene.add(playerShip);

// player HUD rings (world space, flat)
function arcMesh(rIn, rOut, a0, a1, color, opacity, segs = 48) {
  const g = new THREE.RingGeometry(rIn, rOut, segs, 1, a0, a1 - a0);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.rotation.x = -Math.PI/2;
  return m;
}
const hud = new THREE.Group(); scene.add(hud);
// three.js RingGeometry: angle 0 at +x, CCW toward +y. After rotation.x=-90, +y maps to -z (screen up).
// Screen angle convention: 0 = right, CCW. We'll build arcs in that convention.
const ringOuter = arcMesh(7.3, 7.36, 0, Math.PI*2, 0x9fd8ea, 0.34); hud.add(ringOuter);
const ringBase = arcMesh(3.55, 3.62, 0, Math.PI*2, 0x5fb8d8, 0.22); hud.add(ringBase);
// left shield arc (from ~200deg to ~340deg going CCW is left side bottom) -> left side: 100°..250°
const shieldArcBg = arcMesh(3.52, 3.64, Math.PI*0.56, Math.PI*1.42, 0x2a6a80, 0.35); hud.add(shieldArcBg);
const shieldArc = arcMesh(3.52, 3.64, Math.PI*0.56, Math.PI*1.42, 0x7fe6ff, 0.9);
  const shieldGlow = arcMesh(3.3, 3.86, Math.PI*0.56, Math.PI*1.42, 0x3fb0e0, 0.16); hud.add(shieldGlow); hud.add(shieldArc);
// right hull arc: -70°..60°
const hullArcBg = arcMesh(3.5, 3.66, -Math.PI*0.40, Math.PI*0.36, 0x5a2020, 0.45); hud.add(hullArcBg);
const hullArc = arcMesh(3.5, 3.66, -Math.PI*0.40, Math.PI*0.36, 0x8ff0ff, 0.9); hud.add(hullArc);
const dmgArc = arcMesh(3.72, 3.86, -Math.PI*0.40, Math.PI*0.36, 0xff3a2a, 0.9); hud.add(dmgArc);
// tick marks around inner ring
// segmented ticks along the bottom of the inner ring
for (let i = 0; i < 9; i++) {
  const a = Math.PI * 1.2 + i * 0.075;
  const t = arcMesh(3.5, 3.66, a, a + 0.045, 0x9fe8ff, 0.8); hud.add(t);
}
const chargeArc = arcMesh(4.05, 4.15, 0, 0.001, 0x66c8ff, 0.95); hud.add(chargeArc);
let shieldArcFrac = 1, hullArcFrac = 1;
function setArc(mesh, a0, a1) {
  mesh.geometry.dispose();
  mesh.geometry = new THREE.RingGeometry(mesh.userData.ri, mesh.userData.ro, 48, 1, a0, Math.max(0.0001, a1 - a0));
}
for (const m of [shieldArc, hullArc, dmgArc, chargeArc]) { m.userData.ri = m.geometry.parameters.innerRadius; m.userData.ro = m.geometry.parameters.outerRadius; }

// enemy marker rings
function makeEnemyMarker() {
  const g = new THREE.Group();
  const ring = arcMesh(2.5, 2.66, Math.PI*0.62, Math.PI*1.95, 0xff3b2a, 0.95); g.add(ring);
  const ring2 = arcMesh(2.5, 2.62, -Math.PI*0.3, Math.PI*0.42, 0xff3b2a, 0.8); g.add(ring2);
  const cyan = arcMesh(2.3, 2.4, Math.PI*0.7, Math.PI*1.05, 0x5fe0ff, 0.8); g.add(cyan);
  const faint = arcMesh(2.72, 2.76, 0, Math.PI*2, 0xff6a55, 0.18); g.add(faint);
  return g;
}

// ---------------------------------------------------------------- effects
const fxGroup = new THREE.Group(); scene.add(fxGroup);
// sprite pool: reuse FX sprites instead of allocating per particle
const spritePool = [];
function fxSprite(map, color, size, opacity, additive) {
  let s = spritePool.pop();
  if (!s) s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false }));
  const m = s.material;
  m.map = map; m.color.set(color); m.opacity = opacity;
  m.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
  m.rotation = Math.random() * 6; m.needsUpdate = true;
  s.scale.set(size, size, 1); s.visible = true;
  return s;
}
const debrisPool = [];
const wreckMat = new THREE.MeshBasicMaterial({ color: 0x0c0908 });
const debrisGeo = new THREE.TetrahedronGeometry(1);
const debrisMat = new THREE.MeshStandardMaterial({ color: 0x3a3030, flatShading: true, roughness: 0.8 });
function fxDebris(size) {
  let d = debrisPool.pop();
  if (!d) d = new THREE.Mesh(debrisGeo, debrisMat);
  d.scale.setScalar(size); d.rotation.set(0, 0, 0);
  return d;
}
// fixed pool of explosion lights (adding/removing lights would recompile shaders)
const fxLights = [];
for (let i = 0; i < 4; i++) { const L = new THREE.PointLight(0xff9030, 0, 30, 1.6); L.position.y = 2; scene.add(L); fxLights.push({ L, t: 0, life: 1, peak: 0, busy: false }); }
function flashLight(pos, peak, dist, life) {
  let e = fxLights.find(x => !x.busy) || fxLights.reduce((a, b) => (a.t / a.life > b.t / b.life ? a : b));
  e.busy = true; e.t = 0; e.life = life; e.peak = peak;
  e.L.position.set(pos.x, 2, pos.z); e.L.distance = dist; e.L.intensity = peak;
}
function addParticle(p) { fxGroup.add(p.obj); G.particles.push(p); }
// shockwave rings (pooled)
const ringPool = [];
const shockGeo = new THREE.RingGeometry(0.86, 1.0, 48);
function fxRing(color) {
  let m = ringPool.pop();
  if (!m) { m = new THREE.Mesh(shockGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI/2; }
  m.material.color.set(color); m.material.depthTest = false; return m;
}
function explosion(pos, scale = 1, big = true) {
  const P = (map, color, size, opacity, additive, x = pos.x, y = 0.7, z = pos.z) => {
    const s = fxSprite(map, color, size, opacity, additive); s.position.set(x, y, z); return s;
  };
  // 1) short bright flash
  const core = P(glowTex, 0xd8905a, 3.5 * scale, 0.7, true, pos.x, 0.9);
  addParticle({ obj: core, t: 0, life: 0.14, grow: 8 * scale, fade: 1 });
  // 2) big soft orange-brown glow cloud (reel: wide, soft, not a small bright ball)
  const halo = P(glowTex, 0xb46e3c, 16 * scale, 0.5, true, pos.x, 0.5);
  addParticle({ obj: halo, t: 0, life: 1.3, grow: 14 * scale, fade: 0.5 });
  const halo2 = P(glowTex, 0xb4703e, 8 * scale, 0.45, true, pos.x, 0.6);
  addParticle({ obj: halo2, t: 0, life: 0.7, grow: 10 * scale, fade: 0.45 });
  const nf = big ? 7 : 3;
  for (let i = 0; i < nf; i++) {
    const a = Math.random() * Math.PI * 2, d = rand(0.5, 3.0) * scale;
    const sz = (5 + Math.random() * 4) * scale;
    const s = P(smokeTex, i % 2 ? 0xa8602f : 0xc07840, sz, 0.5, true, pos.x + Math.cos(a) * d, 0.7, pos.z + Math.sin(a) * d);
    addParticle({ obj: s, t: 0, life: rand(0.7, 1.1), grow: (5 + Math.random() * 3) * scale, fade: 0.6, drift: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(2.2 * scale), spin: rand(-1.2, 1.2) });
  }
  // warm brown heart (no yellow-white core)
  const hot = P(glowTex, 0xc4804a, 2.6 * scale, 0.6, true, pos.x, 0.8);
  addParticle({ obj: hot, t: 0, life: 0.35, grow: 6 * scale, fade: 0.6 });
  // shockwave ring
  const ring = fxRing(0xffb060); ring.position.set(pos.x, 0.3, pos.z); ring.scale.setScalar(1.2 * scale);
  addParticle({ obj: ring, t: 0, life: 0.4, grow: 16 * scale, fade: 0.07, ring: true });
  // 3) dark smoke puffs: the burning wreck silhouette, lingering and drifting
  const ns = big ? 8 : 4;
  for (let i = 0; i < ns; i++) {
    const a = Math.random() * Math.PI * 2, d = rand(0.3, 2.4) * scale;
    const dark = i % 3 !== 0;
    const sz = (4.5 + Math.random() * 3.5) * scale;
    const s = P(smokeTex, dark ? (i % 2 ? 0x14100e : 0x221a17) : 0x5a524c, sz, dark ? 0.85 : 0.5, false, pos.x + Math.cos(a) * d, 0.9, pos.z + Math.sin(a) * d);
    addParticle({ obj: s, t: 0, life: rand(2.0, 3.0), grow: (2.4 + Math.random() * 1.6) * scale, fade: dark ? 0.85 : 0.5, drift: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(rand(1.0, 2.4) * scale), spin: rand(-0.6, 0.6), delay: 0.18, fadeIn: true });
  }
  // 4) debris sparks
  for (let i = 0; i < (big ? 16 : 6); i++) {
    const s = P(glowTex, Math.random() < 0.5 ? 0xffd070 : 0xff8020, rand(0.25, 0.55) * scale, 1, true, pos.x, 0.6);
    const a = Math.random() * Math.PI * 2, sp = rand(7, 20) * scale;
    addParticle({ obj: s, t: 0, life: rand(0.4, 0.9), grow: 0, fade: 1, vel: new THREE.Vector3(Math.cos(a) * sp, 0, Math.sin(a) * sp), drag: 2.5 });
  }
  for (let i = 0; i < (big ? 8 : 3); i++) {
    const d = fxDebris(rand(0.12, 0.35) * scale);
    d.position.set(pos.x, 0.5, pos.z);
    const a = Math.random() * Math.PI * 2, sp = rand(4, 12) * scale;
    fxGroup.add(d);
    G.debris.push({ obj: d, t: 0, life: rand(0.9, 1.6), vel: new THREE.Vector3(Math.cos(a) * sp, rand(2, 6), Math.sin(a) * sp), rot: new THREE.Vector3(rand(-8, 8), rand(-8, 8), rand(-8, 8)) });
  }
  flashLight(pos, 45 * scale, 40 * scale, 0.6);
  G.shake = Math.max(G.shake, 0.45 * scale);
}
function smallHit(pos, color = 0xffc060) {
  const s = fxSprite(glowTex, color, 1.6, 1, true); s.position.copy(pos); s.position.y = 0.6;
  addParticle({ obj: s, t: 0, life: 0.18, grow: 2, fade: 1 });
  for (let i = 0; i < 4; i++) {
    const k = fxSprite(glowTex, color, 0.3, 1, true); k.position.copy(pos); k.position.y = 0.6;
    const a = Math.random()*Math.PI*2, sp = rand(4, 9);
    addParticle({ obj: k, t: 0, life: 0.3, grow: 0, fade: 1, vel: new THREE.Vector3(Math.cos(a)*sp, 0, Math.sin(a)*sp), drag: 3 });
  }
}

// floating labels (HTML-free: drawn on 2D overlay). Each: world pos, text, color, size, life
function floatText(pos, text, color, size = 18, life = 1.1, vy = 1.5) {
  G.floats.push({ pos: pos.clone(), text, color, size, life, t: 0, vy });
}
function callout(text, color) { G.callout = { text, color }; G.calloutT = 2.4; }
function message(text, t = 2.5) { G.msg = text; G.msgT = t; }

// ---------------------------------------------------------------- enemies
function spawnEnemy(x, z, opts = {}) {
  const ship = makeEnemyShip(); ship.position.set(x, 0, z); scene.add(ship);
  const marker = makeEnemyMarker(); marker.position.set(x, 0.05, z); scene.add(marker);
  const e = {
    ship, marker, pos: new THREE.Vector3(x, 0, z), vel: new THREE.Vector3(), heading: 0, bank: 0,
    hp: opts.hp || 100, maxHp: opts.hp || 100, radius: 1.5, role: opts.role || 'leader', leader: opts.leader || null,
    fireT: rand(1.0, 2.5), alive: true, hitFlash: 0, orbitDir: Math.random() < 0.5 ? 1 : -1, strafeT: rand(2, 4),
    spawnT: 0, dmgShow: 0,
  };
  G.enemies.push(e);
  return e;
}
function startWave(n) {
  G.wave = n;
  const count = Math.min(8, 2 + n);
  const pairs = Math.floor(count / 2);
  const singles = count - pairs * 2;
  for (let i = 0; i < pairs; i++) {
    const a = n === 1 ? rand(-0.5, 0.5) : rand(0, Math.PI*2), d = rand(n === 1 ? 26 : 32, n === 1 ? 30 : 42);
    const x = player.pos.x + Math.sin(a) * d, z = player.pos.z - Math.cos(a) * d;
    // leader + teammate hidden behind (farther from player along same line)
    const dx = Math.sin(a), dz = -Math.cos(a);
    const hp = 70 + n * 8;
    const L = spawnEnemy(x, z, { hp, role: 'leader' });
    spawnEnemy(x + dx * 6.5, z + dz * 6.5, { hp: hp * 0.8, role: 'hider', leader: L });
  }
  for (let i = 0; i < singles; i++) {
    const a = n === 1 ? (Math.random() < 0.5 ? -1 : 1) * rand(0.8, 1.2) : rand(0, Math.PI*2), d = rand(n === 1 ? 24 : 32, n === 1 ? 28 : 42);
    spawnEnemy(player.pos.x + Math.sin(a) * d, player.pos.z - Math.cos(a) * d, { hp: 70 + n * 8, role: 'leader' });
  }
  message('WAVE ' + n, 2.2);
}

// ---------------------------------------------------------------- weapons
const boltGeo = new THREE.BoxGeometry(0.22, 0.22, 2.0);
const pBoltMat = new THREE.MeshBasicMaterial({ color: 0xbff6ff });
const eBoltMat = new THREE.MeshBasicMaterial({ color: 0xffa050 });
// r34: BLAST is the reel's gold "melt" beam: a thin continuous gold laser from the nose,
// with bright gold dash pulses travelling out along it, and a hot impact glow on the target.
const MELT_LEN = 46;
const melt = (() => {
  const g = new THREE.Group(); g.visible = false;
  const mk = (w, color, opacity) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 1), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI/2; g.add(m); return m;
  };
  const halo = mk(0.62, 0xffa020, 0.22);
  const mid = mk(0.26, 0xffc23a, 0.6);
  const core = mk(0.09, 0xfff3c4, 1.0);
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xfff1b0, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
  const dashes = [];
  for (let i = 0; i < 7; i++) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 1.5), dashMat.clone());
    d.rotation.x = -Math.PI/2; d.position.y = 0.03; g.add(d); dashes.push(d);
  }
  const muzzle = glowSprite(0xffc040, 2.4, 0.9); muzzle.material.depthTest = false; g.add(muzzle);
  const hit = glowSprite(0xffb030, 3.0, 0.9); hit.material.depthTest = false; hit.visible = false; scene.add(hit);
  const hitCore = glowSprite(0xfff0b0, 1.3, 0.95); hitCore.material.depthTest = false; hitCore.visible = false; scene.add(hitCore);
  scene.add(g);
  return { g, halo, mid, core, dashes, muzzle, hit, hitCore, on: 0, phase: 0, sparkT: 0 };
})();
function meltTarget(dir) {
  // nearest enemy or asteroid along the beam
  const from = player.pos;
  let best = MELT_LEN, hitE = null;
  for (const e of G.enemies) {
    if (!e.alive) continue;
    const rel = e.pos.clone().sub(from); rel.y = 0;
    const t = rel.dot(dir);
    if (t < 0 || t > best) continue;
    const perp = Math.abs(rel.x * dir.z - rel.z * dir.x);
    if (perp < e.radius + 0.5) { best = t; hitE = e; }
  }
  for (const a of asteroids) {
    const rx = a.x - from.x, rz = a.z - from.z;
    const t = rx * dir.x + rz * dir.z;
    if (t < 0 || t > best) continue;
    const perp = Math.abs(rx * dir.z - rz * dir.x);
    if (perp < a.r) { const tt = t - Math.sqrt(Math.max(0, a.r*a.r - perp*perp)); if (tt < best) { best = Math.max(2, tt); hitE = null; } }
  }
  return { len: best, enemy: hitE };
}
function fireBlaster() {
  if (player.blastCd > 0 || !player.alive) return;
  player.blastCd = player.subsystems.WEAPONS >= 2 ? 0.26 : 0.14;
  const dir = headingToDir(player.heading);
  const tg = meltTarget(dir);
  if (tg.enemy) {
    const e = tg.enemy;
    e.hp -= 9; e.hitFlash = 0.1; e.dmgShow = 1.0;
    floatText(e.pos.clone().add(new THREE.Vector3(rand(-1, 1), 0, -2.2)), '-9', '#ffc24a', 14, 0.8);
    if (e.hp <= 0) killEnemy(e, 1.0);
  }
}
function updateMelt(dt, firing) {
  const m = melt;
  m.on = firing && player.alive ? 1 : Math.max(0, m.on - dt * 8);
  if (m.on <= 0) { m.g.visible = false; m.hit.visible = m.hitCore.visible = false; return; }
  const dir = headingToDir(player.heading);
  const tg = meltTarget(dir);
  const len = Math.max(2.5, tg.len - 1.2);
  m.g.visible = true;
  m.g.position.set(player.pos.x, 0.45, player.pos.z).addScaledVector(dir, 2.6);
  m.g.rotation.y = -player.heading;
  for (const q of [m.halo, m.mid, m.core]) { q.scale.y = len; q.position.z = -len / 2; }
  const flick = 0.85 + Math.random() * 0.15;
  m.halo.material.opacity = 0.22 * m.on; m.mid.material.opacity = 0.6 * m.on * flick; m.core.material.opacity = m.on;
  m.muzzle.material.opacity = 0.9 * m.on; m.muzzle.scale.setScalar(2.2 + Math.random() * 0.5);
  // bright dash pulses travel outward along the beam
  m.phase = (m.phase + dt * 34) % 4.2;
  m.dashes.forEach((d, i) => {
    const z = (i * 4.2 + m.phase) % (m.dashes.length * 4.2);
    d.visible = z < len - 0.6 && firing;
    d.position.z = -z;
    d.material.opacity = m.on;
  });
  const impact = tg.enemy || len < MELT_LEN - 1.5;
  m.hit.visible = m.hitCore.visible = !!impact && firing;
  if (impact) {
    const ip = player.pos.clone().addScaledVector(dir, 2.6 + len);
    m.hit.position.set(ip.x, 0.7, ip.z); m.hitCore.position.set(ip.x, 0.75, ip.z);
    m.hit.scale.setScalar(2.8 + Math.random() * 0.8);
    m.sparkT -= dt;
    if (m.sparkT <= 0 && firing) {
      m.sparkT = 0.05;
      const s = fxSprite(glowTex, Math.random() < 0.5 ? 0xffd060 : 0xff9020, rand(0.3, 0.55), 1, true);
      s.position.set(ip.x, 0.7, ip.z);
      const a = Math.random() * Math.PI * 2, sp = rand(4, 11);
      addParticle({ obj: s, t: 0, life: rand(0.2, 0.4), grow: 0, fade: 1, vel: new THREE.Vector3(Math.cos(a) * sp, 0, Math.sin(a) * sp), drag: 2.5 });
    }
  }
}
function fireEnemyBolt(e) {
  const dir = player.pos.clone().sub(e.pos); dir.y = 0; dir.normalize();
  // lead a bit + inaccuracy
  const spread = (e.role === 'hider' ? 0.05 : 0.08) + (player.subsystems.SENSORS >= 2 ? -0.03 : 0);
  dir.applyAxisAngle(UP, rand(-spread, spread) * 2);
  const b = new THREE.Mesh(boltGeo, eBoltMat);
  const p = e.pos.clone().addScaledVector(dir, 2); p.y = 0.3;
  b.position.copy(p); b.rotation.y = -dirToHeading(dir.x, dir.z); scene.add(b);
  const gl = glowSprite(0xff7030, 1.8, 0.95); b.add(gl);
  G.ebolts.push({ obj: b, pos: p, vel: dir.multiplyScalar(34), life: 2.5, dmg: 7 + G.wave });
}

// railgun beam visual
const dashGeo = new THREE.PlaneGeometry(0.9, 1.9);
function makeBeam(from, dir, len, charge) {
  const g = new THREE.Group();
  const mk = (w, color, opacity) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI/2; m.position.z = -len/2; g.add(m); return m;
  };
  mk(0.42 + charge * 0.22, 0xffe2a0, 0.22);
  mk(0.16 + charge * 0.08, 0xfff1c8, 0.6);
  mk(0.055 + charge * 0.03, 0xfffdf2, 1.0);
  // dashed tracer segments along the beam (reel shows bright dashes)
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1.0, depthTest: false, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  for (let d = 4; d < Math.min(len, 70); d += 7.5) {
    const m = new THREE.Mesh(dashGeo, dashMat);
    m.rotation.x = -Math.PI/2; m.position.z = -d; m.position.y = 0.05; m.renderOrder = 5; m.userData.dash = true; g.add(m);
  }
  g.position.copy(from); g.position.y = 0.5;
  g.rotation.y = -dirToHeading(dir.x, dir.z);
  scene.add(g);
  G.beams.push({ obj: g, t: 0, life: 0.55 });
  const mz = fxSprite(glowTex, 0x8fd8ff, 3.5 + charge * 2.5, 1, true); mz.position.copy(from); mz.position.y = 0.6;
  addParticle({ obj: mz, t: 0, life: 0.3, grow: 1.5, fade: 1 });
  const mz2 = fxSprite(glowTex, 0xfff8e0, 1.8, 1, true); mz2.position.copy(from); mz2.position.y = 0.6;
  addParticle({ obj: mz2, t: 0, life: 0.2, grow: 1, fade: 1 });
}
function fireRailgun(charge) {
  if (!player.alive) return;
  const dir = headingToDir(player.heading);
  const from = player.pos.clone().addScaledVector(dir, 3.4);
  const len = 140;
  makeBeam(from, dir, len, charge);
  const dmg = 95 + 70 * charge;
  // pierce: all enemies within beam width along the line
  const hits = [];
  for (const e of G.enemies) {
    if (!e.alive) continue;
    const rel = e.pos.clone().sub(from); rel.y = 0;
    const t = rel.dot(dir);
    if (t < -1 || t > len) continue;
    const perp = Math.abs(rel.x * dir.z - rel.z * dir.x);
    if (perp < e.radius + 0.6) hits.push({ e, t });
  }
  // asteroids block? no — railgun pierces rocks too (visual only)
  hits.sort((a, b) => a.t - b.t);
  let killed = 0;
  for (const h of hits) {
    const e = h.e;
    const d = Math.round(dmg * rand(0.92, 1.08));
    e.hp -= d; e.hitFlash = 0.15; e.dmgShow = 1.2;
    const hp = e.pos.clone().add(new THREE.Vector3(rand(-0.5, 0.5), 0, -2.2));
    floatText(hp, '-' + d, '#ff4a3a', 20, 1.2);
    if (e.hp <= 0) { killEnemy(e, 1.15); killed++; }
    else explosion(e.pos.clone(), 0.75, true);
  }
  if (hits.length >= 2) {
    G.pierceCount = hits.length; G.pierceFlash = 1.6;
    G.score += 150 * (hits.length - 1);
    floatText(player.pos.clone().add(new THREE.Vector3(0, 0, 5.2)), 'PIERCE x' + hits.length + '  +' + 150 * (hits.length - 1), '#ffd060', 20, 1.6);
  }
  player.railCd = 1.1;
  player.charge = 0;
  G.shake = Math.max(G.shake, 0.6);
}
function killEnemy(e, scale = 1) {
  if (!e.alive) return;
  e.alive = false;
  explosion(e.pos.clone(), scale, true);
  G.kills++; G.score += 100;
  scene.remove(e.marker);
  // dark burning wreck stays briefly, silhouetted against the fire (reel)
  e.ship.traverse(o => { if (o.isMesh) { o.material = wreckMat; } else if (o.isSprite) o.visible = false; });
  G.wrecks.push({ obj: e.ship, t: 0, life: 0.9, spin: rand(-2, 2) });
  // reassign hiders of this leader
  for (const o of G.enemies) if (o.leader === e) { o.leader = null; o.role = 'leader'; }
}

// ---------------------------------------------------------------- player damage
const SUBS = ['SENSORS', 'FRONT', 'ENGINES', 'WEAPONS', 'SHIELDS'];
function damagePlayer(dmg, fromDir) {
  if (!player.alive || player.invuln > 0) return;
  player.hitFlash = 0.2;
  let hullDmg = dmg;
  if (player.shield > 0) {
    const absorbed = Math.min(player.shield, dmg);
    player.shield -= absorbed; hullDmg = (dmg - absorbed) * 0.5;
    smallHit(player.pos.clone().addScaledVector(fromDir || new THREE.Vector3(), 2), 0x66d8ff);
  }
  if (hullDmg > 0) {
    player.hull -= hullDmg;
    // subsystem damage from the side hit
    let sub;
    if (fromDir) {
      const fwd = headingToDir(player.heading);
      const f = fromDir.dot(fwd);
      sub = f > 0.4 ? 'FRONT' : f < -0.4 ? 'ENGINES' : (Math.random() < 0.5 ? 'SENSORS' : 'WEAPONS');
    } else sub = SUBS[Math.floor(Math.random() * SUBS.length)];
    if (Math.random() < 0.35) sub = 'SENSORS';
    player.subsystems[sub] = Math.min(2, player.subsystems[sub] + 1);
    callout(sub + (player.subsystems[sub] >= 2 ? ' DESTROYED' : ' DAMAGED'), player.subsystems[sub] >= 2 ? '#ff5a45' : '#ffd24a');
    floatText(player.pos.clone().add(new THREE.Vector3(rand(-1, 1), 0, -1.5)), '-' + Math.round(hullDmg), '#ff5a45', 16, 1.0);
  } else {
    floatText(player.pos.clone().add(new THREE.Vector3(rand(-1, 1), 0, -1.5)), '-' + Math.round(dmg), '#7fd8ff', 15, 0.9);
  }
  if (player.hull <= 0) {
    player.hull = 0; player.alive = false;
    explosion(player.pos.clone(), 1.6, true);
    scene.remove(playerShip);
    G.state = 'dead';
    if (G.score > G.best) { G.best = G.score; localStorage.setItem('railgun_best', String(G.best)); }
  }
}

// ---------------------------------------------------------------- input
const input = { mx: 0, my: 0, aimWorld: null, mouseAim: false, keys: {}, blast: false, railHold: false, railReleased: false, touch: false };
const joy = { active: false, id: null, ox: 0, oy: 0, x: 0, y: 0 };
const aimTouch = { active: false, id: null, x: 0, y: 0, sx: 0, sy: 0 };
const btns = { rail: { x: 0, y: 0, r: 0, id: null, down: false }, blast: { x: 0, y: 0, r: 0, id: null, down: false } };
function layoutButtons() {
  const W = innerWidth, H = innerHeight;
  const land = W > H;
  const r = Math.min(W, H) * (land ? 0.11 : 0.105);
  btns.rail.r = r * 1.15; btns.blast.r = r * 0.85;
  btns.rail.x = W - r * 1.6 - 14; btns.rail.y = H - r * 1.6 - 18;
  btns.blast.x = btns.rail.x - r * 2.35; btns.blast.y = btns.rail.y + r * 0.55;
  if (land) { btns.blast.x = btns.rail.x - r * 0.3; btns.blast.y = btns.rail.y - r * 2.5; }
}
layoutButtons();
const isTouchDevice = ('ontouchstart' in window) || navigator.maxTouchPoints > 0 || Q.has('touch');
if (isTouchDevice) input.touch = true;

const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function screenToWorld(sx, sy, out = new THREE.Vector3()) {
  const ndc = new THREE.Vector2((sx / innerWidth) * 2 - 1, -(sy / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  raycaster.ray.intersectPlane(groundPlane, out);
  return out;
}
function inBtn(b, x, y) { const dx = x - b.x, dy = y - b.y; return dx*dx + dy*dy < (b.r * 1.25) ** 2; }

addEventListener('keydown', (e) => {
  input.keys[e.code] = true;
  if (e.code === 'Space') { e.preventDefault(); if (G.state !== 'playing') startGame(); }
  if (G.state !== 'playing' && (e.code === 'Enter')) startGame();
});
addEventListener('keyup', (e) => { input.keys[e.code] = false; });
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('contextmenu', (e) => e.preventDefault());
let mouseDown = false, rightDown = false;
addEventListener('mousemove', (e) => { input.mouseAim = true; input.mx = e.clientX; input.my = e.clientY; });
addEventListener('mousedown', (e) => {
  if (G.state !== 'playing') { startGame(); return; }
  input.mouseAim = true; input.mx = e.clientX; input.my = e.clientY;
  if (e.button === 0) mouseDown = true;
  if (e.button === 2) rightDown = true;
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; if (e.button === 2) rightDown = false; });

const touchLayer = renderer.domElement;
touchLayer.addEventListener('touchstart', (e) => {
  e.preventDefault(); input.touch = true;
  if (G.state !== 'playing') { startGame(); return; }
  for (const t of e.changedTouches) {
    const x = t.clientX, y = t.clientY;
    if (inBtn(btns.rail, x, y) && btns.rail.id === null) { btns.rail.id = t.identifier; btns.rail.down = true; continue; }
    if (inBtn(btns.blast, x, y) && btns.blast.id === null) { btns.blast.id = t.identifier; btns.blast.down = true; continue; }
    if (x < innerWidth * 0.45 && !joy.active) { joy.active = true; joy.id = t.identifier; joy.ox = x; joy.oy = y; joy.x = 0; joy.y = 0; continue; }
    if (!aimTouch.active) { aimTouch.active = true; aimTouch.id = t.identifier; aimTouch.x = x; aimTouch.y = y; aimTouch.sx = x; aimTouch.sy = y; }
  }
}, { passive: false });
touchLayer.addEventListener('touchmove', (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (joy.active && t.identifier === joy.id) {
      const R = Math.min(innerWidth, innerHeight) * 0.14;
      let dx = t.clientX - joy.ox, dy = t.clientY - joy.oy; const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      joy.x = dx / R; joy.y = dy / R;
    }
    if (aimTouch.active && t.identifier === aimTouch.id) { aimTouch.x = t.clientX; aimTouch.y = t.clientY; }
  }
}, { passive: false });
function touchEnd(e) {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (joy.active && t.identifier === joy.id) { joy.active = false; joy.id = null; joy.x = joy.y = 0; }
    if (aimTouch.active && t.identifier === aimTouch.id) { aimTouch.active = false; aimTouch.id = null; }
    if (btns.rail.id === t.identifier) { btns.rail.id = null; btns.rail.down = false; }
    if (btns.blast.id === t.identifier) { btns.blast.id = null; btns.blast.down = false; }
  }
}
touchLayer.addEventListener('touchend', touchEnd, { passive: false });
touchLayer.addEventListener('touchcancel', touchEnd, { passive: false });

// ---------------------------------------------------------------- game flow
function clearAll() {
  for (const e of G.enemies) { scene.remove(e.ship); scene.remove(e.marker); }
  for (const b of G.bolts) scene.remove(b.obj);
  for (const b of G.ebolts) scene.remove(b.obj);
  for (const b of G.beams) scene.remove(b.obj);
  for (const p of G.particles) fxGroup.remove(p.obj);
  for (const d of G.debris) fxGroup.remove(d.obj);
  G.enemies = []; G.bolts = []; G.ebolts = []; G.beams = []; G.particles = []; G.debris = []; G.floats = [];
}
function startGame() {
  clearAll();
  Object.assign(player, { heading: 0, bank: 0, shield: 100, hull: 100, alive: true, charge: 0, charging: false, railCd: 0, blastCd: 0, hitFlash: 0, invuln: 1.0 });
  player.pos.set(0, 0, 0); player.vel.set(0, 0, 0);
  player.subsystems = { SENSORS: 0, FRONT: 0, ENGINES: 0, WEAPONS: 0, SHIELDS: 0 };
  if (!playerShip.parent) scene.add(playerShip);
  G.score = 0; G.kills = 0; G.state = 'playing'; G.callout = null; G.pierceFlash = 0;
  camTarget.copy(player.pos);
  startWave(1);
}
function updateCamera(dt) {
  const W = innerWidth, H = innerHeight;
  const portrait = H >= W;
  // view height in world units
  const viewH = portrait ? 64 : 46;
  const dist = (viewH / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const fwd = headingToDir(player.heading);
  const look = player.pos.clone();
  // player sits lower-center: shift look target forward (screen up)
  look.z -= portrait ? 7 : 6;
  look.x += player.vel.x * 0.15;
  camTarget.lerp(look, 1 - Math.exp(-dt * 4));
  camera.position.set(camTarget.x, Math.sin(CAM_ELEV) * dist, camTarget.z + Math.cos(CAM_ELEV) * dist);
  if (G.shake > 0) { camera.position.x += rand(-1, 1) * G.shake; camera.position.z += rand(-1, 1) * G.shake; }
  camera.lookAt(camTarget.x, 0, camTarget.z);
  camera.updateMatrixWorld();
}

// ---------------------------------------------------------------- update
const ARENA = 70;
function updatePlayer(dt) {
  if (!player.alive) return;
  // movement
  let ix = 0, iz = 0;
  if (input.keys['KeyW'] || input.keys['ArrowUp']) iz -= 1;
  if (input.keys['KeyS'] || input.keys['ArrowDown']) iz += 1;
  if (input.keys['KeyA'] || input.keys['ArrowLeft']) ix -= 1;
  if (input.keys['KeyD'] || input.keys['ArrowRight']) ix += 1;
  if (joy.active) { ix += joy.x; iz += joy.y; }
  const il = Math.hypot(ix, iz); if (il > 1) { ix /= il; iz /= il; }
  const engineMul = player.subsystems.ENGINES >= 2 ? 0.55 : player.subsystems.ENGINES === 1 ? 0.8 : 1;
  const ACC = 48 * engineMul, MAXV = 17 * engineMul;
  player.vel.x += ix * ACC * dt; player.vel.z += iz * ACC * dt;
  const drag = Math.exp(-dt * (il > 0.05 ? 2.2 : 3.2));
  player.vel.multiplyScalar(drag);
  const sp = Math.hypot(player.vel.x, player.vel.z); if (sp > MAXV) player.vel.multiplyScalar(MAXV / sp);
  player.pos.addScaledVector(player.vel, dt);
  // arena bounds
  const r = Math.hypot(player.pos.x, player.pos.z);
  if (r > ARENA) { player.pos.multiplyScalar(ARENA / r); player.vel.multiplyScalar(0.5); }
  // asteroid collision
  for (const a of asteroids) {
    const dx = player.pos.x - a.x, dz = player.pos.z - a.z, d = Math.hypot(dx, dz), min = a.r + 1.6;
    if (d < min && d > 0.001) { player.pos.x = a.x + dx / d * min; player.pos.z = a.z + dz / d * min; player.vel.multiplyScalar(0.4); }
  }
  // aim
  let aim = null;
  if (aimTouch.active) {
    // aim toward the touch point on the right side (absolute), relative to player screen pos
    const w = screenToWorld(aimTouch.x, aimTouch.y);
    aim = dirToHeading(w.x - player.pos.x, w.z - player.pos.z);
  } else if (input.mouseAim && !aimTouch.active && !joy.active) {
    const w = screenToWorld(input.mx, input.my);
    aim = dirToHeading(w.x - player.pos.x, w.z - player.pos.z);
  } else if (il > 0.1 && joy.active) {
    aim = dirToHeading(ix, iz);
  }
  const turnRate = (player.subsystems.SENSORS >= 2 ? 3.2 : 5.5);
  if (aim !== null) {
    const d = angDiff(aim, player.heading);
    const step = clamp(d, -turnRate * dt, turnRate * dt);
    player.heading += step;
  }
  const turnVel = angDiff(player.heading, player.prevHeading) / Math.max(dt, 1e-3);
  player.prevHeading = player.heading;
  player.bank += (clamp(-turnVel * 0.12, -0.6, 0.6) - player.bank) * Math.min(1, dt * 8);

  // weapons
  const wantBlast = mouseDown || btns.blast.down || input.keys['KeyJ'];
  if (wantBlast) fireBlaster();
  updateMelt(dt, wantBlast);
  player.blastCd -= dt;
  const wantRail = rightDown || input.keys['Space'] || btns.rail.down;
  player.railCd = Math.max(0, player.railCd - dt);
  if (wantRail && player.railCd <= 0) {
    player.charging = true;
    player.charge = Math.min(1, player.charge + dt / 0.9);
  } else if (player.charging && !G.debugHold) {
    player.charging = false;
    if (player.charge > 0.15) fireRailgun(player.charge); else player.charge = 0;
  }
  // shield regen
  if (player.subsystems.SHIELDS < 2) player.shield = Math.min(100, player.shield + dt * (player.subsystems.SHIELDS ? 2 : 5));
  player.invuln = Math.max(0, player.invuln - dt);
  player.hitFlash = Math.max(0, player.hitFlash - dt);

  // visuals
  playerShip.position.copy(player.pos);
  playerShip.rotation.set(0, -player.heading, 0);
  playerShip.rotateZ(player.bank);
  playerShip.position.y = 0.2 + Math.sin(G.time * 3) * 0.05;
  const flick = 0.85 + Math.random() * 0.3 + Math.min(1, sp / MAXV) * 0.4;
  for (const eg of playerShip.userData.engines) eg.scale.setScalar(1.0 * flick);
  for (const fl of playerShip.userData.flames) { fl.scale.set(1, flick, 1); fl.material.opacity = 0.6 + 0.3 * flick; }
  const mz = playerShip.userData.muzzle;
  if (player.charging) { const s = 1.2 + player.charge * 4.5 + Math.random() * 0.3; mz.scale.setScalar(s); mz.material.opacity = 0.6 + player.charge * 0.4; }
  else mz.material.opacity = Math.max(0, mz.material.opacity - dt * 4);
  if (player.hitFlash > 0) playerShip.traverse(o => { if (o.isMesh) o.material.emissive && o.material.emissive.setRGB(0.6, 0.1, 0.1); });
  else playerShip.traverse(o => { if (o.isMesh && o.material.emissive && o.material !== mats.glass) o.material.emissive.setRGB(0, 0, 0); });
}

function updateEnemies(dt) {
  const list = G.enemies;
  for (const e of list) {
    if (!e.alive) continue;
    if (e.frozen) { e.marker.position.set(e.pos.x, 0.05, e.pos.z); e.dmgShow = Math.max(0, e.dmgShow - dt); continue; }
    e.spawnT += dt;
    const toP = player.pos.clone().sub(e.pos); toP.y = 0; const distP = toP.length(); toP.normalize();
    let desired = new THREE.Vector3();
    let targetHeading;
    const speed = 9 + G.wave * 0.4;
    if (e.role === 'hider' && e.leader && e.leader.alive) {
      // stay behind the leader on the line from player through leader
      const L = e.leader;
      const away = L.pos.clone().sub(player.pos); away.y = 0; away.normalize();
      const slot = L.pos.clone().addScaledVector(away, 6.5);
      desired.copy(slot.sub(e.pos));
      const dl = desired.length();
      desired.normalize().multiplyScalar(Math.min(speed * 1.25, dl * 2.2));
      targetHeading = dirToHeading(toP.x, toP.z);
    } else {
      // leader: keep distance ~ 20-26, strafe around player
      e.strafeT -= dt; if (e.strafeT <= 0) { e.strafeT = rand(2.5, 5); e.orbitDir *= -1; }
      const tangent = new THREE.Vector3(-toP.z, 0, toP.x).multiplyScalar(e.orbitDir);
      const radial = (distP - 23) * 0.25;
      desired.copy(tangent).multiplyScalar(speed * 0.75).addScaledVector(toP, clamp(radial, -speed, speed));
      targetHeading = dirToHeading(toP.x, toP.z);
    }
    // separation from other enemies & asteroids
    for (const o of list) {
      if (o === e || !o.alive) continue;
      const d = o.pos.distanceTo(e.pos);
      if (d < 4.2 && d > 0.01) desired.addScaledVector(e.pos.clone().sub(o.pos).normalize(), (4.2 - d) * 3);
    }
    for (const a of asteroids) {
      const dx = e.pos.x - a.x, dz = e.pos.z - a.z, d = Math.hypot(dx, dz);
      if (d < a.r + 5) desired.add(new THREE.Vector3(dx / d, 0, dz / d).multiplyScalar((a.r + 5 - d) * 3));
    }
    const rr = Math.hypot(e.pos.x, e.pos.z);
    if (rr > ARENA + 8) desired.addScaledVector(e.pos.clone().normalize(), -8);
    e.vel.lerp(desired, 1 - Math.exp(-dt * 2.5));
    e.pos.addScaledVector(e.vel, dt);
    for (const a of asteroids) {
      const dx = e.pos.x - a.x, dz = e.pos.z - a.z, d = Math.hypot(dx, dz), min = a.r + 1.5;
      if (d < min && d > 0.001) { e.pos.x = a.x + dx / d * min; e.pos.z = a.z + dz / d * min; }
    }
    const prev = e.heading;
    const dh = angDiff(targetHeading, e.heading);
    e.heading += clamp(dh, -3.5 * dt, 3.5 * dt);
    const tv = angDiff(e.heading, prev) / Math.max(dt, 1e-3);
    e.bank += (clamp(-tv * 0.12, -0.6, 0.6) - e.bank) * Math.min(1, dt * 8);
    e.ship.position.copy(e.pos); e.ship.position.y = 0.2 + Math.sin(G.time * 3 + e.pos.x) * 0.05;
    e.ship.rotation.set(0, -e.heading, 0); e.ship.rotateZ(e.bank);
    const fl = 0.85 + Math.random() * 0.3;
    for (const eg of e.ship.userData.engines) eg.scale.setScalar(0.8 * fl);
    for (const f of e.ship.userData.flames) f.scale.set(1, fl, 1);
    e.marker.position.set(e.pos.x, 0.05, e.pos.z);
    e.marker.rotation.y += dt * 0.4;
    // fire
    e.fireT -= dt;
    if (e.fireT <= 0 && distP < 45 && e.spawnT > 1.2 && player.alive) {
      e.fireT = rand(1.4, 2.6) * (e.role === 'hider' ? 1.3 : 1) / (1 + G.wave * 0.06);
      fireEnemyBolt(e);
    }
    e.hitFlash = Math.max(0, e.hitFlash - dt);
    e.dmgShow = Math.max(0, e.dmgShow - dt);
  }
  G.enemies = list.filter(e => e.alive);
  // wave progression
  if (G.state === 'playing' && G.enemies.length === 0) {
    G.waveTimer += dt;
    if (G.waveTimer > 2.2) { G.waveTimer = 0; G.score += 250; startWave(G.wave + 1); player.shield = Math.min(100, player.shield + 40); player.hull = Math.min(100, player.hull + 15); }
  }
}

function updateBolts(dt) {
  for (const b of G.bolts) {
    b.pos.addScaledVector(b.vel, dt); b.life -= dt; b.obj.position.copy(b.pos);
    for (const e of G.enemies) {
      if (!e.alive) continue;
      if (e.pos.distanceTo(b.pos) < e.radius + 0.4) {
        b.life = 0; e.hp -= b.dmg; e.hitFlash = 0.1; e.dmgShow = 1.0;
        smallHit(b.pos.clone(), 0x9ff0ff);
        floatText(e.pos.clone().add(new THREE.Vector3(rand(-1, 1), 0, -2.2)), '-' + b.dmg, '#ff6a55', 14, 0.8);
        if (e.hp <= 0) killEnemy(e, 1.0);
        break;
      }
    }
    for (const a of asteroids) if (Math.hypot(a.x - b.pos.x, a.z - b.pos.z) < a.r) { b.life = 0; smallHit(b.pos.clone(), 0xccccaa); }
  }
  for (const b of G.bolts) if (b.life <= 0) scene.remove(b.obj);
  G.bolts = G.bolts.filter(b => b.life > 0);
  for (const b of G.ebolts) {
    b.pos.addScaledVector(b.vel, dt); b.life -= dt; b.obj.position.copy(b.pos);
    if (player.alive && player.pos.distanceTo(b.pos) < player.radius + 0.3) {
      b.life = 0;
      const from = b.vel.clone().normalize().negate();
      damagePlayer(b.dmg, from);
      smallHit(b.pos.clone(), 0xff8040);
      const fl = fxSprite(glowTex, 0xffa040, 3.2, 0.9, true); fl.position.copy(b.pos); fl.position.y = 0.7; addParticle({ obj: fl, t: 0, life: 0.25, grow: 2, fade: 0.9 });
    }
    for (const a of asteroids) if (Math.hypot(a.x - b.pos.x, a.z - b.pos.z) < a.r) { b.life = 0; smallHit(b.pos.clone(), 0xccccaa); }
  }
  for (const b of G.ebolts) if (b.life <= 0) scene.remove(b.obj);
  G.ebolts = G.ebolts.filter(b => b.life > 0);
}

function updateFx(dt) {
  for (const p of G.particles) {
    p.t += dt;
    const k = p.t / p.life;
    {
      if (p.grow) { const s = p.obj.scale.x + p.grow * dt; p.obj.scale.set(s, s, 1); }
      let o = p.fade * Math.max(0, 1 - k);
      if (p.delay && p.t < p.delay) o *= p.t / p.delay;
      if (p.fadeIn) o = p.fade * Math.min(1, p.t / 0.35) * Math.max(0, 1 - Math.max(0, k - 0.35) / 0.65);
      p.obj.material.opacity = o;
      if (p.vel) { p.obj.position.addScaledVector(p.vel, dt); if (p.drag) p.vel.multiplyScalar(Math.exp(-p.drag * dt)); }
      if (p.drift) p.obj.position.addScaledVector(p.drift, dt);
      if (p.spin) p.obj.material.rotation += p.spin * dt;
    }
    if (p.t >= p.life) { fxGroup.remove(p.obj); (p.ring ? ringPool : spritePool).push(p.obj); p.dead = true; }
  }
  G.particles = G.particles.filter(p => !p.dead);
  for (const e of fxLights) { if (e.busy) { e.t += dt; e.L.intensity = e.peak * Math.max(0, 1 - e.t / e.life); if (e.t >= e.life) { e.busy = false; e.L.intensity = 0; } } }
  for (const w of G.wrecks) { w.t += dt; w.obj.rotation.y += w.spin * dt; w.obj.position.y = 0.2 + w.t * 0.3; const k = w.t / w.life; w.obj.scale.setScalar(1.2 * (1 - 0.35 * k)); if (w.t >= w.life) { scene.remove(w.obj); w.dead = true; } }
  G.wrecks = G.wrecks.filter(w => !w.dead);
  for (const d of G.debris) {
    d.t += dt; d.obj.position.addScaledVector(d.vel, dt); d.vel.y -= 9 * dt;
    if (d.obj.position.y < 0.1) { d.obj.position.y = 0.1; d.vel.y *= -0.4; d.vel.x *= 0.8; d.vel.z *= 0.8; }
    d.obj.rotation.x += d.rot.x * dt; d.obj.rotation.y += d.rot.y * dt;
    if (d.t >= d.life) { fxGroup.remove(d.obj); debrisPool.push(d.obj); d.dead = true; }
  }
  G.debris = G.debris.filter(d => !d.dead);
  for (const b of G.beams) {
    b.t += dt; const k = b.t / b.life;
    b.obj.children.forEach((m, i) => { if (m.userData.dash) { m.position.z -= 40 * dt; return; } m.material.opacity = [0.22, 0.6, 1][i] * (1 - k); m.scale.x = 1 - k * 0.5; });
    if (b.obj.children[3]) b.obj.children[3].material.opacity = 0.95 * (1 - k);
    if (b.t >= b.life) { scene.remove(b.obj); b.dead = true; }
  }
  G.beams = G.beams.filter(b => !b.dead);
  for (const f of G.floats) { f.t += dt; }
  G.floats = G.floats.filter(f => f.t < f.life);
  for (const a of asteroids) a.mesh.rotation.y += a.spin * dt;
  G.shake = Math.max(0, G.shake - dt * 2.2);
  G.pierceFlash = Math.max(0, G.pierceFlash - dt);
  G.calloutT = Math.max(0, G.calloutT - dt);
  G.msgT = Math.max(0, G.msgT - dt);
}

function updateHud(dt) {
  hud.position.set(player.pos.x, 0.08, player.pos.z);
  hud.visible = player.alive;
  const sf = player.shield / 100, hf = player.hull / 100;
  if (Math.abs(sf - shieldArcFrac) > 0.01) { shieldArcFrac = sf; setArc(shieldArc, Math.PI*0.56, Math.PI*0.56 + Math.PI*0.86 * Math.max(sf, 0.001)); }
  if (Math.abs(hf - hullArcFrac) > 0.01) {
    hullArcFrac = hf;
    // hull arc fills from bottom-right upward; damage (red) shows missing part
    const a0 = -Math.PI*0.40, a1 = Math.PI*0.36;
    setArc(hullArc, a0, a0 + (a1 - a0) * Math.max(hf, 0.001));
    setArc(dmgArc, a0 + (a1 - a0) * hf, a1);
    dmgArc.visible = hf < 0.999;
    hullArc.material.color.set(hf < 0.35 ? 0xffb060 : 0x8ff0ff);
  }
  const cf = player.charging ? player.charge : (player.railCd > 0 ? 1 - player.railCd / 1.1 : 0);
  chargeArc.visible = cf > 0.01;
  if (cf > 0.01) setArc(chargeArc, Math.PI*1.5 - Math.PI * 0.5 * cf, Math.PI*1.5);
  chargeArc.material.color.set(player.railCd > 0 && !player.charging ? 0x3a7a90 : (player.charge >= 1 ? 0xffffff : 0x66c8ff));
  ringOuter.rotation.z = 0;
}

// ---------------------------------------------------------------- 2D overlay
const ui = document.getElementById('ui');
const ctx = ui.getContext('2d');
function resize() {
  const W = innerWidth, H = innerHeight;
  renderer.setSize(W, H);
  composer.setSize(W, H);
  ui.width = W * DPR; ui.height = H * DPR; ui.style.width = W + 'px'; ui.style.height = H + 'px';
  camera.aspect = W / H; camera.updateProjectionMatrix();
  layoutButtons();
}
const proj = new THREE.Vector3();
function toScreen(p) {
  proj.copy(p).project(camera);
  return { x: (proj.x * 0.5 + 0.5) * innerWidth, y: (-proj.y * 0.5 + 0.5) * innerHeight, z: proj.z };
}
function pxPerUnit() {
  const a = toScreen(new THREE.Vector3(0, 0, 0)), b = toScreen(new THREE.Vector3(1, 0, 0));
  return Math.hypot(b.x - a.x, b.y - a.y);
}
function drawText(text, x, y, size, color, align = 'center', weight = 700, spacing = 0) {
  ctx.font = weight + ' ' + size + 'px "Arial Narrow", "Roboto Condensed", Arial, sans-serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (spacing) {
    // manual letter spacing
    const chars = [...text]; const widths = chars.map(c => ctx.measureText(c).width + spacing);
    const total = widths.reduce((a, b) => a + b, 0) - spacing;
    let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    ctx.textAlign = 'left';
    for (let i = 0; i < chars.length; i++) {
      ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = size * 0.22; ctx.strokeText(chars[i], cx, y);
      ctx.fillStyle = color; ctx.fillText(chars[i], cx, y);
      cx += widths[i];
    }
    ctx.textAlign = align;
    return;
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = size * 0.22; ctx.strokeText(text, x, y);
  ctx.fillStyle = color; ctx.fillText(text, x, y);
}
function drawOverlay() {
  const W = innerWidth, H = innerHeight;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const ppu = pxPerUnit();
  const portrait = H >= W;

  if (G.state !== 'title') {
    // enemy HP numbers
    for (const e of G.enemies) {
      const s = toScreen(e.pos.clone().add(new THREE.Vector3(0, 0.5, -2.9)));
      const size = clamp(ppu * 0.75, 12, 22);
      drawText('+' + Math.max(0, Math.ceil(e.hp)), s.x, s.y, size, '#7fe6ff', 'center', 800);
    }
    // floating damage numbers
    for (const f of G.floats) {
      const k = f.t / f.life;
      const p = f.pos.clone(); p.z -= f.vy * f.t * 1.2;
      const s = toScreen(p);
      ctx.globalAlpha = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      drawText(f.text, s.x, s.y, f.size * (1 + 0.3 * Math.max(0, 0.15 - k) / 0.15), f.color, 'center', 800);
      ctx.globalAlpha = 1;
    }
    // callout under player ring, curved along the bottom arc
    if (G.callout && G.calloutT > 0 && player.alive) {
      const c = toScreen(player.pos);
      const R = 3.25 * ppu;
      const text = G.callout.text;
      ctx.globalAlpha = Math.min(1, G.calloutT / 0.5);
      const size = clamp(ppu * 0.62, 11, 19);
      ctx.font = '800 ' + size + 'px "Arial Narrow", Arial, sans-serif';
      const chars = [...text]; const sp = size * 0.08;
      const widths = chars.map(ch => ctx.measureText(ch).width + sp);
      const total = widths.reduce((a, b) => a + b, 0);
      let ang = Math.PI / 2 + (total / R) / 2; // start at left, canvas angles: PI/2 = bottom
      for (let i = 0; i < chars.length; i++) {
        const half = widths[i] / 2 / R;
        ang -= half;
        const x = c.x + Math.cos(ang) * R, y = c.y + Math.sin(ang) * R * 0.92;
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang - Math.PI / 2);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = size * 0.25; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.strokeText(chars[i], 0, 0);
        ctx.fillStyle = G.callout.color; ctx.fillText(chars[i], 0, 0);
        ctx.restore();
        ang -= half;
      }
      ctx.globalAlpha = 1;
    }
    // top HUD
    const pad = 12;
    const alive = G.enemies.length;
    if (portrait) {
      drawText('SCORE ' + G.score, pad, pad + 10, 16, '#bfefff', 'left', 800, 1);
      drawText('WAVE ' + G.wave, W - pad, pad + 10, 16, '#bfefff', 'right', 800, 1);
      drawText('BEST ' + G.best, W - pad, pad + 30, 12, '#6fa8c0', 'right', 700, 1);
      drawText('ENEMIES ' + alive, pad, pad + 30, 12, '#ff8a75', 'left', 700, 1);
    } else {
      // landscape: one slim line across the top
      drawText('SCORE ' + G.score, pad, pad + 8, 15, '#bfefff', 'left', 800, 1);
      ctx.font = '800 15px "Arial Narrow", Arial, sans-serif';
      const sw = ctx.measureText('SCORE ' + G.score).width;
      drawText('ENEMIES ' + alive, pad + sw + 22, pad + 8, 13, '#ff8a75', 'left', 700, 1);
      drawText('WAVE ' + G.wave, W - pad, pad + 8, 15, '#bfefff', 'right', 800, 1);
      ctx.font = '800 15px "Arial Narrow", Arial, sans-serif';
      const ww = ctx.measureText('WAVE ' + G.wave).width;
      drawText('BEST ' + G.best, W - pad - ww - 22, pad + 8, 13, '#6fa8c0', 'right', 700, 1);
    }
    // railgun status
    const rs = player.railCd > 0 ? 'RAILGUN RECHARGING' : player.charging ? 'RAILGUN ' + Math.round(player.charge * 100) + '%' : 'RAILGUN READY';
    drawText(rs, W / 2, H - (portrait ? 8 : 8) - 6, 11, player.railCd > 0 ? '#6fa8c0' : '#8fe6ff', 'center', 700, 1);
    if (G.msgT > 0) {
      ctx.globalAlpha = Math.min(1, G.msgT);
      drawText(G.msg, W / 2, portrait ? H * 0.12 : H * 0.16, portrait ? 30 : 30, '#ffe0a0', 'center', 800, 4);
      ctx.globalAlpha = 1;
    }
    if (G.pierceFlash > 0) {
      ctx.globalAlpha = Math.min(1, G.pierceFlash);
      drawText('RAILGUN THROUGH ' + (G.pierceCount === 2 ? 'BOTH' : G.pierceCount), W / 2, portrait ? H * 0.155 : H * 0.25, portrait ? 20 : 22, '#ffd060', 'center', 800, 2);
      ctx.globalAlpha = 1;
    }
  }

  // touch controls
  if (input.touch && G.state === 'playing') {
    // joystick
    const R = Math.min(W, H) * 0.14;
    const jx = joy.active ? joy.ox : Math.min(W, H) * 0.2, jy = joy.active ? joy.oy : H - Math.min(W, H) * 0.2;
    ctx.globalAlpha = joy.active ? 0.55 : 0.3;
    ctx.beginPath(); ctx.arc(jx, jy, R, 0, Math.PI*2); ctx.strokeStyle = '#8fe6ff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(jx + joy.x * R, jy + joy.y * R, R * 0.42, 0, Math.PI*2); ctx.fillStyle = 'rgba(143,230,255,0.35)'; ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
    // buttons
    for (const [name, b] of Object.entries(btns)) {
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI*2);
      ctx.fillStyle = b.down ? 'rgba(120,220,255,0.45)' : 'rgba(10,40,60,0.55)'; ctx.fill();
      ctx.strokeStyle = name === 'rail' ? '#9fe8ff' : '#7fd0e8'; ctx.lineWidth = name === 'rail' ? 3 : 2; ctx.stroke();
      if (name === 'rail') {
        const cf = player.charging ? player.charge : 0;
        if (cf > 0) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r + 5, -Math.PI/2, -Math.PI/2 + Math.PI*2*cf); ctx.strokeStyle = cf >= 1 ? '#ffffff' : '#66c8ff'; ctx.lineWidth = 4; ctx.stroke(); }
        if (player.railCd > 0) { ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI*2); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill(); }
        drawText('RAILGUN', b.x, b.y - b.r * 0.12, b.r * 0.34, '#dff8ff', 'center', 800, 1);
        drawText('HOLD', b.x, b.y + b.r * 0.3, b.r * 0.26, '#9fd8ee', 'center', 700, 1);
      } else {
        drawText('BLAST', b.x, b.y, b.r * 0.36, '#dff8ff', 'center', 800, 1);
      }
    }
  }

  // screens
  if (G.state === 'title' || G.state === 'dead') {
    ctx.fillStyle = 'rgba(2,10,18,0.55)'; ctx.fillRect(0, 0, W, H);
    const big = portrait ? 40 : 52;
    if (G.state === 'title') {
      drawText('RAILGUN', W / 2, H * 0.36, big, '#dff8ff', 'center', 900, 8);
      drawText('SPACE COMBAT', W / 2, H * 0.36 + big * 0.8, big * 0.4, '#7fd0e8', 'center', 700, 6);
      const lines = input.touch || isTouchDevice
        ? ['LEFT STICK: FLY', 'RIGHT SIDE: AIM', 'HOLD RAILGUN TO CHARGE, RELEASE TO FIRE', 'RAILGUN PIERCES EVERY SHIP IN LINE']
        : ['WASD: FLY    MOUSE: AIM', 'LEFT CLICK: BLASTER', 'HOLD RIGHT CLICK / SPACE: CHARGE RAILGUN, RELEASE TO FIRE', 'RAILGUN PIERCES EVERY SHIP IN LINE'];
      lines.forEach((l, i) => drawText(l, W / 2, H * 0.56 + i * 22, portrait ? 13 : 15, '#bfefff', 'center', 700, 1));
      drawText(input.touch || isTouchDevice ? 'TAP TO START' : 'CLICK OR PRESS SPACE TO START', W / 2, H * 0.76, portrait ? 18 : 20, '#ffd060', 'center', 800, 3);
    } else {
      drawText('SHIP DESTROYED', W / 2, H * 0.38, big * 0.8, '#ff6a55', 'center', 900, 5);
      drawText('SCORE ' + G.score + '   WAVE ' + G.wave, W / 2, H * 0.38 + big, big * 0.45, '#dff8ff', 'center', 800, 2);
      drawText('BEST ' + G.best, W / 2, H * 0.38 + big * 1.6, big * 0.35, '#7fd0e8', 'center', 700, 2);
      drawText(input.touch || isTouchDevice ? 'TAP TO RESTART' : 'CLICK OR PRESS SPACE TO RESTART', W / 2, H * 0.7, portrait ? 18 : 20, '#ffd060', 'center', 800, 3);
    }
  }
}

// ---------------------------------------------------------------- composer
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.7, 0.5, 0.72);
composer.addPass(bloom);
composer.addPass(new OutputPass());
addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- main loop
const clock = new THREE.Clock();
let frames = 0, fpsT = 0, fps = 0;
function tick() {
  requestAnimationFrame(tick);
  let dt = Math.min(clock.getDelta(), 0.05);
  if (Q.has('simdt')) dt = +Q.get('simdt');
  G.time += dt;
  if (G.state === 'playing') {
    updatePlayer(dt);
    updateEnemies(dt);
    updateBolts(dt);
  } else if (G.state === 'title') {
    // idle: slowly rotate player for the title screen
    playerShip.rotation.y += dt * 0.3;
    for (const eg of playerShip.userData.engines) eg.scale.setScalar(1.0 * (0.85 + Math.random() * 0.3));
  }
  updateFx(dt);
  updateHud(dt);
  updateCamera(dt);
  updateWisps(dt);
  composer.render();
  drawOverlay();
  frames++; fpsT += dt; if (fpsT > 1) { fps = frames / fpsT; frames = 0; fpsT = 0; }
}
// initial camera placement
camTarget.set(0, 0, -7);
tick();

// ---------------------------------------------------------------- debug/test API
window.__game = {
  G, player, start: startGame,
  state: () => ({ state: G.state, wave: G.wave, score: G.score, enemies: G.enemies.length, hull: player.hull, shield: player.shield, charge: player.charge, fps: Math.round(fps) }),
  // line up two enemies in front of the player for the pierce shot
  lineup() {
    clearAll();
    const dir = headingToDir(player.heading);
    const a = player.pos.clone().addScaledVector(dir, 17);
    const b = player.pos.clone().addScaledVector(dir, 24);
    const L = spawnEnemy(a.x, a.z, { hp: 95 });
    const Hd = spawnEnemy(b.x, b.z, { hp: 115, role: 'hider', leader: L });
    for (const e of [L, Hd]) { e.fireT = 999; e.vel.set(0, 0, 0); e.frozen = true; }
    L.fireT = 3; Hd.fireT = 3;
    return true;
  },
  charge(v) { player.charge = v; player.charging = true; G.debugHold = true; },
  fire(v = 1) { player.charging = false; G.debugHold = false; fireRailgun(v); },
  crowd() {
    clearAll();
    const base = player.pos.clone();
    const spots = [[-14, -30, 'leader'], [-12, -37, 'hider'], [8, -26, 'leader'], [10, -33, 'hider'], [20, -14, 'leader'], [-24, -12, 'leader'], [2, -44, 'leader']];
    let lastL = null;
    for (const [x, z, role] of spots) {
      const e = spawnEnemy(base.x + x, base.z + z, { hp: role === 'hider' ? 63 : 78, role, leader: role === 'hider' ? lastL : null });
      if (role === 'leader') lastL = e;
      e.frozen = true; e.fireT = 999;
    }
    return true;
  },
  setHeading(h) { player.heading = h; player.prevHeading = h; },
  screen: (x, y, z) => toScreen(new THREE.Vector3(x, y, z)),
  callout,
};
if (Q.has('autostart')) startGame();
