// Ghost Guide: one card per creature, with a live Three.js preview rendered from the real models
// (a single shared renderer, copied onto each card canvas — phones cannot open eight WebGL contexts).
import * as THREE from 'three';
import { GHOSTS, GUIDE, GHOST_ORDER } from './config.js?v=11';
import { makeGhost } from './models.js?v=11';
import { creatureAnim, animateCreature } from './anim.js?v=11';

let raf = 0, renderer = null, items = [], last = 0;

function frameMesh(mesh, cam) {
  const box = new THREE.Box3().setFromObject(mesh);
  const c = box.getCenter(new THREE.Vector3());
  const s = box.getSize(new THREE.Vector3());
  const span = Math.max(s.x, s.y, s.z, 0.5);
  // eye-level 3/4, not from above — Wisp/Puff were reading as top-down on wide phone canvases
  const ground = !!mesh.userData.ground;
  if (ground) {
    cam.position.set(c.x + span * 0.55, c.y + span * 0.28, c.z + span * 2.25);
    cam.lookAt(c.x, c.y - span * 0.02, c.z);
  } else {
    cam.position.set(c.x + span * 0.65, c.y + span * 0.02, c.z + span * 2.45);
    cam.lookAt(c.x, c.y + span * 0.02, c.z);
  }
}

function fitCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(64, Math.round(canvas.clientWidth * dpr));
  const h = Math.max(64, Math.round(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
}

function loop(now) {
  raf = requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;
  const t = now / 1000;
  if (!renderer) return;
  for (const it of items) {
    const r = it.canvas.getBoundingClientRect();
    if (r.bottom < -20 || r.top > innerHeight + 20 || r.width < 4) continue;
    fitCanvas(it.canvas);
    animateCreature(it.mesh, it.anim, 0, 0, 0, 0, 0, dt, t);
    it.pivot.rotation.y = t * 0.55;
    const aspect = it.canvas.width / Math.max(1, it.canvas.height);
    if (Math.abs(it.cam.aspect - aspect) > 0.01) { it.cam.aspect = aspect; it.cam.updateProjectionMatrix(); }
    renderer.setSize(it.canvas.width, it.canvas.height, false);
    renderer.render(it.scene, it.cam);
    const ctx = it.canvas.getContext('2d');
    ctx.clearRect(0, 0, it.canvas.width, it.canvas.height);
    ctx.drawImage(renderer.domElement, 0, 0);
  }
}

export function guideCardsHTML() {
  return GHOST_ORDER.map((kind) => {
    const g = GHOSTS[kind], d = GUIDE[kind];
    const dang = (d.danger || 'Safe').toLowerCase();
    const two = g.need > 1 ? 'Two hunters' : 'One hunter';
    const stun = 'Stun first';
    return `<article class="gcard" data-kind="${kind}">
      <canvas class="gpic" width="256" height="256" aria-hidden="true"></canvas>
      <div class="ginfo">
        <div class="ghead"><h3>${g.name}</h3>
          <div class="gmeta"><span class="gdang ${dang}">${d.danger}</span><span class="gneed">${two}</span><span class="gpay">$${g.bounty}</span></div>
        </div>
        <p class="gblurb">${d.blurb}</p>
        <p class="gcatch"><span class="gtag">${stun}</span> ${d.catch}</p>
      </div>
    </article>`;
  }).join('');
}

export function startGuide(root) {
  stopGuide();
  if (!root) return;
  root.innerHTML = guideCardsHTML();
  renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;pointer-events:none;opacity:0';
  document.body.appendChild(renderer.domElement);
  for (const kind of GHOST_ORDER) {
    const canvas = root.querySelector(`[data-kind="${kind}"] canvas`);
    if (!canvas) continue;
    const def = GHOSTS[kind];
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(28, 1, 0.05, 30);
    const pivot = new THREE.Group();
    const mesh = makeGhost(kind, def);
    pivot.add(mesh);
    scene.add(pivot);
    scene.add(new THREE.HemisphereLight(0xffe4c4, 0x161210, 0.85));
    const key = new THREE.DirectionalLight(0xffe7c0, 1.15);
    key.position.set(2.2, 3.2, 3.6);
    scene.add(key);
    const fill = new THREE.DirectionalLight(def.color, 0.35);
    fill.position.set(-2, 1.2, -1);
    scene.add(fill);
    frameMesh(mesh, cam);
    items.push({ kind, canvas, scene, cam, mesh, pivot, anim: creatureAnim() });
  }
  last = performance.now();
  raf = requestAnimationFrame(loop);
}

export function stopGuide() {
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  if (renderer) {
    renderer.dispose();
    if (renderer.domElement && renderer.domElement.parentNode) renderer.domElement.parentNode.removeChild(renderer.domElement);
  }
  renderer = null;
  for (const it of items) {
    it.scene.traverse((o) => {
      if (o.geometry) o.geometry.dispose?.();
      if (o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) { if (m.map) m.map.dispose?.(); m.dispose?.(); }
      }
    });
  }
  items = [];
}
