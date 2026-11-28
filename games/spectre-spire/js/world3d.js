// Three.js view: a dark, grimy building lit mostly by headlamps and a few tired ceiling lamps,
// finished with a film pass (grain, vignette, slight colour fringing, soft bloom). Everything that
// moves is drawn from snapshots.
import * as THREE from 'three';
import { HUNTERS, GHOSTS, T } from './config.js?v=11';
import { GHOST_KINDS, LOOT_KINDS } from './sim.js?v=11';
import { makeHunter, makeGhost, makeHead, makeViewGun, makeBeamCone, makeOpenable } from './models.js?v=11';
import { hunterAnim, animateHunter, kickHunter, creatureAnim, animateCreature } from './anim.js?v=11';
import { flowField, flowDir } from './tower.js?v=11';

const RED = new THREE.Color(0xff3020), WHITE = new THREE.Color(0xffffff);
const PAD_COL = { idle: 0x2e4a40, active: 0x3fcf8a, extracting: 0xe0b040, done: 0x1c2a24 };
const LAMP_POOL = 5;

// film pass: chromatic fringe, soft bloom, filmic tone curve, vignette and grain
const POST_VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const POST_FS = `
precision highp float;
uniform sampler2D tDiffuse; uniform vec2 res; uniform float time; uniform float exposure; uniform float hurt;
varying vec2 vUv;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main(){
  vec2 c = vUv - 0.5; float r2 = dot(c, c);
  vec2 off = c * (0.0012 + r2 * 0.006);
  vec3 col;
  col.r = texture2D(tDiffuse, vUv + off).r;
  col.g = texture2D(tDiffuse, vUv).g;
  col.b = texture2D(tDiffuse, vUv - off).b;
  // soft bloom from bright spots (lamps, eyes, the headlamp hot spot)
  vec3 b = vec3(0.0); vec2 px = 1.0 / res;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398; vec2 d = vec2(cos(a), sin(a));
    b += max(texture2D(tDiffuse, vUv + d * px * 7.0).rgb - 0.75, 0.0);
    b += max(texture2D(tDiffuse, vUv + d * px * 16.0).rgb - 0.75, 0.0) * 0.6;
  }
  col += b * 0.16;
  col = aces(col * exposure);
  // gentle grade: warm mids, crushed cool blacks
  col = pow(col, vec3(1.0/2.2));
  col = mix(col, col * vec3(1.06, 0.98, 0.9), 0.5);
  col = max(col - 0.012, 0.0) * 1.012;
  float vig = smoothstep(0.85, 0.18, length(c * vec2(1.0, 0.85)));
  col *= mix(0.35, 1.0, vig);
  col = mix(col, vec3(0.5, 0.0, 0.0), hurt * (1.0 - vig) * 0.6);
  float g = hash(vUv * res + fract(time) * 100.0) - 0.5;
  col += g * 0.055;
  gl_FragColor = vec4(col, 1.0);
}`;

// world-space grime for the merged level mesh: blotchy stains, darker floor edges and wall bottoms
function grimeMaterial() {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWPos; varying vec3 vWN;
float gh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float gn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(gh(i), gh(i+vec3(1,0,0)), f.x), mix(gh(i+vec3(0,1,0)), gh(i+vec3(1,1,0)), f.x), f.y),
             mix(mix(gh(i+vec3(0,0,1)), gh(i+vec3(1,0,1)), f.x), mix(gh(i+vec3(0,1,1)), gh(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float n = gn(vWPos * 1.7) * 0.55 + gn(vWPos * 5.3) * 0.3 + gn(vWPos * 17.0) * 0.15;
  float stain = smoothstep(0.38, 0.2, gn(vWPos * 0.45 + 3.1));
  float k = mix(0.7, 1.08, n) * (1.0 - stain * 0.35);
  float wall = 1.0 - abs(vWN.y);
  k *= mix(1.0, 0.55 + 0.45 * smoothstep(0.0, 0.9, vWPos.y), wall);       // dirt rises up the walls
  k *= mix(1.0, 0.82 + 0.18 * smoothstep(0.0, 0.35, fract(vWPos.x * 0.5) ) , (1.0 - wall) * step(vWPos.y, 0.1) * 0.6); // worn floor boards
  diffuseColor.rgb *= k;
}`);
  };
  return m;
}

export class View {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020202);
    this.scene.fog = new THREE.Fog(0x050404, 3, 15);
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 60);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    // almost no ambient light: you see what your headlamp and the odd lamp show you
    this.hemi = new THREE.HemisphereLight(0x8a7a66, 0x1a1410, 0.09); this.scene.add(this.hemi);
    // the headlamp: a warm, tight cone with a soft edge
    this.flash = new THREE.SpotLight(0xffe7c0, 16, T.flashDistance, T.flashAngle, T.flashPenumbra, T.flashDecay);
    this.flash.position.set(0, 0.06, -0.3); this.camera.add(this.flash);
    this.flash.target.position.set(0, -0.12, -6); this.camera.add(this.flash.target);
    this.near = new THREE.PointLight(0xffe0b8, 0.35, 3, 2); this.near.position.set(0, 0.6, 0.6); this.camera.add(this.near); // faint spill so your own feet are not pitch black
    this.mateLights = [0, 1].map(() => { const l = new THREE.SpotLight(0xffe7c0, 18, 14, T.flashAngle, T.flashPenumbra, 1.6); this.scene.add(l, l.target); l.visible = false; return l; });
    this.lampLights = Array.from({ length: LAMP_POOL }, () => { const l = new THREE.PointLight(0xffb060, 0, 7, 1.8); this.scene.add(l); return l; });
    // tiny lights on the closest creatures only, so they read in the dark without washing the level
    this.ghostLights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffffff, 0, 4.2, 2); this.scene.add(l); return l; });
    this._fwd = new THREE.Vector3();
    this._toG = new THREE.Vector3();
    this.gun = null;
    this.static = null;
    this.ghosts = new Map(); this.loot = new Map(); this.hunters = new Map(); this.pads = []; this.wards = []; this.opens = new Map();
    this.tmp = new THREE.Vector3();
    this.path = null; this.pathT = 0;
    this.hurt = 0;
    // post-processing target and pass
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: true });
    this.postMat = new THREE.ShaderMaterial({ vertexShader: POST_VS, fragmentShader: POST_FS, depthTest: false, depthWrite: false,
      uniforms: { tDiffuse: { value: this.rt.texture }, res: { value: new THREE.Vector2(4, 4) }, time: { value: 0 }, exposure: { value: 1.05 }, hurt: { value: 0 } } });
    this.postScene = new THREE.Scene();
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMat));
    this.post = true;
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    this.rt.setSize(Math.round(w * pr), Math.round(h * pr));
    this.postMat.uniforms.res.value.set(Math.round(w * pr), Math.round(h * pr));
    this.w = w; this.h = h;
  }

  setGun(color) {
    if (this.gun) this.camera.remove(this.gun);
    this.gun = makeViewGun(color);
    this.gun.scale.setScalar(0.45);
    this.gun.position.set(0.26, -0.25, -0.55);
    this.camera.add(this.gun);
  }

  // ---------- static level merged into one vertex-coloured mesh with the grime shader
  buildFloor(floor) {
    this.clearFloor();
    this.floor = floor;
    const pal = floor.pal || {};
    this.scene.fog.color.set(pal.fog || 0x050404); this.scene.background.set(pal.fog || 0x050404).multiplyScalar(0.5);
    const tpl = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
    const tp = tpl.attributes.position.array, tn = tpl.attributes.normal.array, nv = tp.length / 3;
    const count = floor.boxes.length;
    const pos = new Float32Array(count * nv * 3), nor = new Float32Array(count * nv * 3), col = new Float32Array(count * nv * 3);
    const c = new THREE.Color();
    floor.boxes.forEach((b, k) => {
      c.set(b.c);
      const jitter = 1 + (((k * 7919) % 13) / 13 - 0.5) * 0.08;
      for (let i = 0; i < nv; i++) {
        const o = (k * nv + i) * 3;
        pos[o] = b.x + tp[i * 3] * b.sx; pos[o + 1] = b.y + tp[i * 3 + 1] * b.sy; pos[o + 2] = b.z + tp[i * 3 + 2] * b.sz;
        nor[o] = tn[i * 3]; nor[o + 1] = tn[i * 3 + 1]; nor[o + 2] = tn[i * 3 + 2];
        col[o] = c.r * jitter; col[o + 1] = c.g * jitter; col[o + 2] = c.b * jitter;
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeBoundingSphere();
    this.static = new THREE.Mesh(g, grimeMaterial());
    this.scene.add(this.static);
    // lamp bulbs and small glows (unlit, so they read from far away in the dark)
    const gg = new THREE.SphereGeometry(0.1, 8, 6), gm = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.glows = new THREE.InstancedMesh(gg, gm, Math.max(1, floor.glows.length));
    const m = new THREE.Matrix4(), gc = new THREE.Color();
    floor.glows.forEach((p, i) => { m.makeTranslation(p.x, p.y, p.z); this.glows.setMatrixAt(i, m); this.glows.setColorAt(i, gc.set(p.c || pal.lamp || 0xffb060).multiplyScalar(1.6)); });
    this.glows.count = floor.glows.length;
    this.scene.add(this.glows);
    // lamps that can light up (a few nearest get real lights each frame); some flicker
    this.lamps = floor.lamps.map((l, i) => ({ ...l, seed: i * 1.37, on: 1 }));
    for (const o of (floor.opens || [])) {
      const mesh = makeOpenable(o);
      this.scene.add(mesh);
      this.opens.set(o.id, { mesh, def: o, t: 0 });
    }
    // containment pads: glowing top, a console monitor and a ceiling vent that drops to extract
    for (const p of floor.pads) {
      const grp = new THREE.Group(); grp.position.set(p.x, 0, p.z);
      const top = new THREE.Mesh(new THREE.PlaneGeometry(T.padSize, T.padSize).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: PAD_COL.idle, transparent: true, opacity: 0.55, depthWrite: false }));
      top.position.y = 0.09; grp.add(top);
      const frame = new THREE.Mesh(new THREE.RingGeometry(T.padSize * 0.62, T.padSize * 0.7, 4, 1).rotateX(-Math.PI / 2).rotateY(Math.PI / 4), new THREE.MeshBasicMaterial({ color: 0xffd060, transparent: true, opacity: 0.7 }));
      frame.position.y = 0.1; grp.add(frame);
      const can = document.createElement('canvas'); can.width = 128; can.height = 80;
      const tex = new THREE.CanvasTexture(can); tex.colorSpace = THREE.SRGBColorSpace;
      const mon = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.29), new THREE.MeshBasicMaterial({ map: tex }));
      mon.position.set(0, 1.5, T.padSize / 2 + 0.27); mon.rotation.y = Math.PI; grp.add(mon); // faces the pad (-z side)
      const vent = new THREE.Mesh(new THREE.BoxGeometry(T.padSize * 0.9, 0.3, T.padSize * 0.9), new THREE.MeshLambertMaterial({ color: 0x3a3a36 }));
      vent.position.y = T.wallH - 0.75; grp.add(vent);
      // hazard-lit lip under the vent so you see it coming down in the dark
      const lip = new THREE.Mesh(new THREE.PlaneGeometry(T.padSize * 0.9, T.padSize * 0.9).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe0b040, transparent: true, opacity: 0.0, depthWrite: false }));
      lip.position.y = -0.16; vent.add(lip);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(T.padSize * 0.3, T.padSize * 0.38, 1, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd070, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      grp.add(beam);
      this.scene.add(grp);
      this.pads.push({ id: p.id, grp, top, frame, mon, can, tex, vent, lip, beam, key: '', x: p.x, z: p.z });
      this.lamps.push({ x: p.x, y: 1.0, z: p.z, c: PAD_COL.idle, i: 1.2, d: 4, flick: 0, pad: p.id, seed: 0, on: 1 });
    }
  }

  clearFloor() {
    const rm = (o) => { if (o) { this.scene.remove(o); } };
    rm(this.static); rm(this.glows);
    if (this.static) { this.static.geometry.dispose(); }
    for (const m of [this.ghosts, this.loot, this.opens]) { for (const v of m.values()) rm(v.mesh); m.clear(); }
    for (const p of this.pads) rm(p.grp); this.pads = [];
    this.wards.forEach((w) => rm(w)); this.wards = [];
    if (this.path) { rm(this.path); this.path = null; }
  }


  syncOpens(snap, dt) {
    const rows = new Map((snap.op || []).map((r) => [r[0], r]));
    for (const [id, o] of this.opens) {
      const row = rows.get(id);
      const want = row ? row[1] : 0;
      o.t += ((want ? 1 : 0) - o.t) * Math.min(1, dt * 6);
      const k = o.t * o.t * (3 - 2 * o.t);
      for (const p of o.mesh.userData.pivots) {
        if (p.typ === 'slide') p.g.position.z = (p.g.userData.z0) + p.slide * k;
        else if (p.typ === 'lid') p.g.rotation.x = p.swing * k;
        else p.g.rotation.y = p.swing * k;
      }
    }
  }

  // ---------- dynamic things from a (possibly interpolated) snapshot
  sync(snap, me, dt, t, opts = {}) {
    const reveal = snap.rv > 0;
    this.syncOpens(snap, dt);
    const seen = new Set();
    for (const g of snap.g) {
      const [id, ki, x, y, z, face, st, cap, hp, acc] = g;
      seen.add(id);
      let o = this.ghosts.get(id);
      const kind = GHOST_KINDS[ki], def = GHOSTS[kind];
      if (!o) { const mesh = makeGhost(kind, def); this.scene.add(mesh); o = { mesh, kind, a: creatureAnim() }; this.ghosts.set(id, o); }
      const m = o.mesh, u = m.userData;
      m.position.set(x, y + (u.ground ? 0.14 * def.size : 0), z);
      let df = face - m.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); m.rotation.y += df * Math.min(1, dt * 6);
      const { stunned, wind, sleep } = animateCreature(m, o.a, x, y, z, st, cap / 100, dt, t);
      const cam = this.camera;
      this._toG.set(x - cam.position.x, y - cam.position.y, z - cam.position.z);
      const dist = this._toG.length();
      if (dist > 0.001) this._toG.multiplyScalar(1 / dist);
      this._fwd.set(0, 0, -1).applyQuaternion(cam.quaternion);
      const facing = this._fwd.dot(this._toG);
      const inBeam = facing > 0.78 && dist < 18;
      // close-up pops (and phones) blow out if halo + eyes + point light stay at long-range strength
      const close = dist < 3 ? Math.max(0.22, (dist - 0.45) / 2.55) : 1;
      u.m.emissiveIntensity = ((u.ground ? 0.16 : 0.42) + (wind ? 0.9 : 0) + (acc / 100) * 0.5 + (stunned ? 0.1 : 0) + (inBeam ? 0.55 : 0.08)) * (0.55 + 0.45 * close);
      u.m.color.copy(u.baseColor).lerp(new THREE.Color(0x2a2620), u.ground ? 0.28 : 0.1);
      if (inBeam) u.m.color.lerp(WHITE, 0.12);
      if (wind) { u.m.color.lerp(RED, 0.6); u.m.emissive.copy(RED); } else u.m.emissive.copy(u.baseColor);
      if (stunned) u.m.color.lerp(WHITE, 0.25 * close);
      u.eyeM.emissiveIntensity = (sleep ? 0.15 : (inBeam ? 3.2 : 2.2)) * (0.45 + 0.55 * close);
      if (u.rim) u.rim.material.opacity = ((u.ground ? 0.16 : 0.3) + (inBeam ? 0.16 : 0) + Math.sin(t * 2.2) * 0.05) * (0.4 + 0.6 * close);
      if (u.halo) u.halo.material.opacity = ((u.ground ? 0.2 : 0.36) + (inBeam ? 0.12 : 0) + Math.sin(t * 1.7) * 0.04) * (0.3 + 0.7 * close);
      u.m.depthTest = !reveal; m.renderOrder = reveal ? 10 : 0;
      o.st = st; o.cap = cap; o.hp = hp;
      o.lx = x; o.ly = y + 0.45 * def.size; o.lz = z; o.dist = dist; o.facing = facing;
    }
    for (const [id, o] of this.ghosts) if (!seen.has(id)) { this.scene.remove(o.mesh); this.ghosts.delete(id); }
    const lit = [...this.ghosts.values()].filter((o) => o.facing > 0.12 && o.dist < 14).sort((a, b) => a.dist - b.dist);
    this.ghostLights.forEach((L, i) => {
      const o = lit[i];
      if (!o) { L.intensity = 0; return; }
      L.color.copy(o.mesh.userData.baseColor);
      L.position.set(o.lx, o.ly, o.lz);
      const near = o.dist < 3 ? Math.max(0.15, (o.dist - 0.45) / 2.55) : 1;
      L.intensity = (o.mesh.userData.ground ? 0.45 : 0.7) * near;
      L.distance = o.mesh.userData.ground ? 3.2 : 4.4;
    });

    // fallen hunters' heads: settle where they land, glow softly so friends can find them
    seen.clear();
    for (const l of snap.l) {
      const [id, x, y, z, ry, , , , ki, , , owner] = l;
      if (LOOT_KINDS[ki] !== 'head') continue;
      seen.add(id);
      let o = this.loot.get(id);
      if (!o) { const hh = snap.h[owner]; const mesh = makeHead(HUNTERS[hh ? hh[1] : 0].color); this.scene.add(mesh); o = { mesh }; this.loot.set(id, o); }
      o.mesh.position.set(x, y, z);
      o.mesh.userData.body.rotation.set(0.5, ry, 0.3);
      o.mesh.userData.halo.material.opacity = 0.35 + Math.sin(t * 3) * 0.25;
      o.mesh.userData.halo.position.y = 0.02 - y;
    }
    for (const [id, o] of this.loot) if (!seen.has(id)) { this.scene.remove(o.mesh); this.loot.delete(id); }

    // other hunters (not me): IK-driven figures with headlamps
    seen.clear();
    const mates = [];
    for (const pid of Object.keys(snap.h)) {
      if (pid === me) continue;
      const h = snap.h[pid];
      const [, hi, , hp, down, , turbo, , , , x, y, z, yaw, pitch, suck] = h;
      seen.add(pid);
      let o = this.hunters.get(pid);
      if (!o) {
        const mesh = makeHunter(HUNTERS[hi].color); this.scene.add(mesh);
        const cone = makeBeamCone(); cone.position.set(0, 0.37, -0.34); mesh.userData.head.add(cone);
        o = { mesh, cone, hi, a: hunterAnim() }; this.hunters.set(pid, o);
      }
      const m = o.mesh, u = m.userData;
      m.position.set(x, down ? Math.max(0, y) : y, z);
      animateHunter(m, o.a, { x, y, z, yaw, pitch, down, suck: suck && !down }, dt, t);
      o.cone.visible = !down; o.cone.material.opacity = suck ? 0.07 : 0.035;
      u.ring.visible = !down;
      u.glass.material.emissiveIntensity = turbo ? 1 + Math.sin(t * 12) * 0.5 : 1;
      o.suck = suck && !down; o.down = down; o.hp = hp; o.turbo = turbo;
      if (!down) mates.push({ x, y, z, yaw, pitch, d: 0 });
    }
    for (const [pid, o] of this.hunters) if (!seen.has(pid)) { this.scene.remove(o.mesh); this.hunters.delete(pid); }
    const cp = this.camera.position;
    mates.forEach((m2) => { m2.d = Math.hypot(m2.x - cp.x, m2.z - cp.z); });
    mates.sort((a, b) => a.d - b.d);
    this.mateLights.forEach((l, i) => {
      const m2 = mates[i]; l.visible = !!m2 && m2.d < 20;
      if (!l.visible) return;
      const cpch = Math.cos(m2.pitch);
      l.position.set(m2.x, m2.y + 1.55, m2.z);
      l.target.position.set(m2.x - Math.sin(m2.yaw) * cpch * 5, m2.y + 1.55 + Math.sin(m2.pitch) * 5, m2.z - Math.cos(m2.yaw) * cpch * 5);
    });

    // pads: colour by state, monitor shows what has been cashed in, the vent drops while extracting
    const pd = new Map((snap.pd || []).map((q) => [q[0], q]));
    for (const p of this.pads) {
      const q = pd.get(p.id); const state = q ? ['idle', 'active', 'extracting', 'done'][q[1]] : 'idle';
      const need = (this.floor.pads.find((x) => x.id === p.id) || {}).need || 0, got = q ? Math.round(q[2]) : 0;
      const col = PAD_COL[state];
      p.top.material.color.set(col);
      p.top.material.opacity = state === 'done' ? 0.25 : state === 'idle' ? 0.35 + Math.sin(t * 2 + p.id) * 0.1 : 0.38 + Math.sin(t * 6) * 0.1;
      p.frame.visible = state !== 'done';
      const ventY = state === 'extracting' ? T.wallH - 0.75 - (1 - Math.max(0, q[3]) / T.extractTime) * 0.4 : T.wallH - 0.75;
      p.vent.position.y += (ventY - p.vent.position.y) * Math.min(1, dt * 6);
      const ex = state === 'extracting';
      p.lip.material.opacity = ex ? 0.5 + Math.sin(t * 12) * 0.15 : state === 'active' ? 0.25 : 0;
      p.lip.material.color.set(ex ? 0xffc040 : 0x3fcf8a);
      // a column of light between pad and vent while it extracts
      const top = p.vent.position.y - 0.15;
      p.beam.visible = ex; if (ex) { p.beam.scale.set(1, Math.max(0.05, top - 0.1), 1); p.beam.position.y = 0.1 + (top - 0.1) / 2; p.beam.material.opacity = 0.05 + Math.sin(t * 20) * 0.015; }
      const key = state + got + '/' + need;
      if (key !== p.key) { p.key = key; drawMonitor(p.can, state, got, need); p.tex.needsUpdate = true; }
      const lamp = this.lamps.find((l) => l.pad === p.id); if (lamp) { lamp.c = col; lamp.i = state === 'done' ? 0 : state === 'idle' ? 0.9 : 2.2; }
    }

    // wards
    const wl = snap.w || [];
    while (this.wards.length < wl.length) {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: 0x66b8ff, transparent: true, opacity: 0.35, depthWrite: false, wireframe: true }));
      this.scene.add(m); this.wards.push(m);
    }
    while (this.wards.length > wl.length) this.scene.remove(this.wards.pop());
    wl.forEach(([x, z, tl, r], i) => { const m = this.wards[i]; m.position.set(x, 0.2, z); const s = r * (1 + Math.sin(t * 6) * 0.03) * Math.min(1, tl * 2); m.scale.set(s, s * 0.85, s); });

    this.updateLamps(t, snap.lv);
  }

  // a few nearest lamps get real lights; flickering ones stutter and buzz
  updateLamps(t, leaving) {
    if (!this.lamps) return;
    const cp = this.camera.position;
    const list = this.lamps.filter((l) => l.i > 0).map((l) => ({ l, d: Math.hypot(l.x - cp.x, l.z - cp.z) })).sort((a, b) => a.d - b.d);
    this.lampLights.forEach((L, i) => {
      const e = list[i];
      if (!e || e.d > 18) { L.intensity = 0; return; }
      const l = e.l;
      let k = 1;
      if (l.flick || leaving) {
        const s = Math.sin(t * 13 + l.seed * 7) + Math.sin(t * 31 + l.seed * 3) + Math.sin(t * 2.3 + l.seed);
        k = s > 1.6 ? 0.15 : s > 1.2 ? 0.6 : 1;
        if (Math.sin(t * 0.7 + l.seed) > 0.93) k = 0.05; // drops out completely now and then
      }
      L.position.set(l.x, l.y, l.z); L.color.set(l.c); L.intensity = l.i * k; L.distance = l.d;
      l.on = k;
    });
  }

  // a hunter got spooked or shoved: knock their figure around
  kick(pid, dx, dz) { const o = this.hunters.get(pid); if (o) kickHunter(o.a, dx, dz, o.mesh.rotation.y); }

  // glowing breadcrumbs from the player to a target (the active pad, the next pad, or the van)
  showPath(fromX, fromZ, seconds, target) {
    const f = this.floor; if (!f) return;
    const tg = target || { x: f.elevator.x, z: f.elevator.z };
    const ff = flowField(f, tg.x, tg.z);
    const pts = []; let x = fromX, z = fromZ;
    for (let i = 0; i < 500; i++) {
      const d = flowDir(f, ff, x, z); if (!d || d.at) break;
      x += d.x * 0.25; z += d.z * 0.25; if (i % 4 === 0) pts.push(x, 0.12, z);
    }
    if (this.path) this.scene.remove(this.path);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.path = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffd060, size: 0.18, transparent: true, depthTest: false, opacity: 0.9 }));
    this.path.renderOrder = 11;
    this.scene.add(this.path); this.pathT = seconds;
  }
  updatePath(dt) { if (this.path) { this.pathT -= dt; this.path.material.opacity = Math.min(1, this.pathT) * (0.6 + Math.sin(performance.now() / 150) * 0.3); if (this.pathT <= 0) { this.scene.remove(this.path); this.path = null; } } }

  render(t = performance.now() / 1000) {
    if (!this.post) { this.renderer.render(this.scene, this.camera); return; }
    this.hurt = Math.max(0, this.hurt - 0.02);
    this.postMat.uniforms.time.value = t; this.postMat.uniforms.hurt.value = this.hurt;
    this.renderer.setRenderTarget(this.rt);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCam);
  }
}

// pad console screen: a little face plus what has been cashed in
function drawMonitor(can, state, got, need) {
  const g = can.getContext('2d');
  g.fillStyle = '#0a0f0c'; g.fillRect(0, 0, 128, 80);
  const col = state === 'active' ? '#58ffb0' : state === 'extracting' ? '#ffd060' : state === 'done' ? '#3a5a50' : '#7aa898';
  g.strokeStyle = col; g.lineWidth = 3; g.strokeRect(3, 3, 122, 74);
  g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 22px monospace';
  const face = state === 'idle' ? '-_-' : state === 'active' ? 'o_o' : state === 'extracting' ? '^o^' : '^_^';
  g.fillText(face, 64, 24);
  g.font = 'bold 18px monospace';
  g.fillText(state === 'idle' ? 'STEP ON' : state === 'done' ? 'DONE' : `$${got}/${need}`, 64, 56);
}
