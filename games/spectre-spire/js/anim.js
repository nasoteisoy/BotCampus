// Spring-driven secondary motion for hunters, creatures and jars.
// Everything here moves whole parts (rotation, position, scale of groups); no mesh is deformed.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export class Spring {
  constructor(k = 60, d = 8, x = 0) { this.k = k; this.d = d; this.x = x; this.v = 0; }
  step(target, dt) {
    for (let t = dt; t > 0; t -= 1 / 60) { const h = Math.min(t, 1 / 60); this.v += ((target - this.x) * this.k - this.v * this.d) * h; this.x += this.v * h; }
    return this.x;
  }
}

// velocity and acceleration from positions we are told about (snapshots are interpolated, so this is smooth enough)
function track(a, x, y, z, dt) {
  if (a.px === undefined) { a.px = x; a.py = y; a.pz = z; a.vx = a.vy = a.vz = a.ax = a.az = 0; }
  const k = Math.min(1, dt * 12), inv = 1 / Math.max(dt, 1 / 120);
  const vx = (x - a.px) * inv, vy = (y - a.py) * inv, vz = (z - a.pz) * inv;
  const nvx = a.vx + (clamp(vx, -12, 12) - a.vx) * k, nvy = a.vy + (clamp(vy, -15, 15) - a.vy) * k, nvz = a.vz + (clamp(vz, -12, 12) - a.vz) * k;
  a.ax += ((nvx - a.vx) * inv - a.ax) * k; a.az += ((nvz - a.vz) * inv - a.az) * k;
  a.vx = nvx; a.vy = nvy; a.vz = nvz; a.px = x; a.py = y; a.pz = z;
}

// ---------- hunters
export function hunterAnim() {
  return { lean: new Spring(55, 7), roll: new Spring(55, 7), headX: new Spring(90, 6), headZ: new Spring(90, 6), squash: new Spring(160, 9),
    tumble: new Spring(38, 5), spin: new Spring(30, 3.5), pomX: new Spring(45, 2.6), pomZ: new Spring(45, 2.6),
    armL: new Spring(70, 7), armR: new Spring(70, 7), splay: new Spring(40, 4), phase: Math.random() * 6, blink: 2 + Math.random() * 3, wide: 0, air: false };
}
export function kickHunter(a, dx, dz, yaw) {
  const f = -(Math.sin(yaw) * dx + Math.cos(yaw) * dz), side = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
  a.lean.v -= f * 10; a.roll.v += side * 10; a.spin.v += (side >= 0 ? 1 : -1) * 16; a.squash.v -= 5; a.headX.v += 10; a.pomX.v += 14; a.wide = 0.9;
}
export function animateHunter(m, a, s, dt, t) {
  const u = m.userData;
  track(a, s.x, s.y, s.z, dt);
  const sy = Math.sin(s.yaw), cy = Math.cos(s.yaw);
  const fwd = -(sy * a.vx + cy * a.vz), side = cy * a.vx - sy * a.vz;
  const accF = -(sy * a.ax + cy * a.az), accS = cy * a.ax - sy * a.az;
  const speed = Math.hypot(a.vx, a.vz), amp = Math.min(1, speed / 2.6);
  // walk cycle
  a.phase += Math.min(speed, 7) * dt * 2.6;
  const step = Math.sin(a.phase);
  u.legL.rotation.x = step * 0.85 * amp; u.legR.rotation.x = -step * 0.85 * amp;
  // body leans into motion, lags on starts and stops
  const lean = a.lean.step(clamp(fwd * 0.07 + accF * 0.02, -0.5, 0.5), dt);
  const roll = a.roll.step(clamp(-side * 0.04 - accS * 0.015, -0.4, 0.4), dt);
  u.torso.rotation.x = -lean; u.torso.rotation.z = roll;
  u.hips.position.y = 0.5 + Math.abs(step) * 0.06 * amp;
  // bobble head: follows the body late, nods on every step, looks where the hunter aims
  const hx = a.headX.step(clamp(lean * 0.9 + accF * 0.025 + s.pitch * 0.55, -0.7, 0.7), dt);
  const hz = a.headZ.step(clamp(-roll * 1.4 + accS * 0.02, -0.6, 0.6), dt);
  if (amp > 0.2 && Math.abs(step) < 0.15 && !a.stepped) { a.headX.v += 1.6 * amp; a.pomX.v += 3 * amp; a.stepped = true; }
  if (Math.abs(step) > 0.5) a.stepped = false;
  u.neck.rotation.x = hx; u.neck.rotation.z = hz;
  // arms: the free arm swings and flops, the nozzle arm aims (both reach forward when carrying)
  const carrying = s.hold >= 0;
  const aim = -1.35 + s.pitch * 0.9;
  const al = a.armL.step(carrying ? -1.45 + s.pitch * 0.5 : -step * 0.8 * amp + lean * 0.8, dt);
  const ar = a.armR.step(carrying ? -1.45 + s.pitch * 0.5 : aim, dt);
  const jit = s.suck ? Math.sin(t * 55) * 0.06 : 0;
  u.armL.rotation.x = al; u.armR.rotation.x = ar + jit;
  // squash and stretch: stretch going up, squish on landing
  const air = s.y > 0.06;
  if (a.air && !air) { a.squash.v -= 6 + Math.min(6, Math.abs(a.vy) * 0.6); a.pomX.v += 8; }
  a.air = air;
  const sq = a.squash.step(air ? clamp(a.vy * 0.025, -0.15, 0.2) : 0, dt);
  // tumble over when spooked, with a springy overshoot; limbs splay like a ragdoll
  const tb = a.tumble.step(s.down ? 1 : 0, dt), sp = a.splay.step(s.down ? 1 : 0, dt);
  const spin = a.spin.step(0, dt);
  u.rig.rotation.set(tb * 1.45, spin, 0);
  u.rig.position.y = clamp(tb, 0, 1.2) * 0.32;
  u.rig.scale.set(1 - sq * 0.45, 1 + sq, 1 - sq * 0.45);
  u.armL.rotation.z = -0.12 - sp * 1.1 - amp * 0.08 + (s.down ? Math.sin(t * 9) * 0.08 : 0);
  u.armR.rotation.z = 0.12 + sp * 1.1;
  if (s.down) { u.armR.rotation.x = -0.3; u.armL.rotation.x = -0.3; }
  u.legL.rotation.z = -sp * 0.35; u.legR.rotation.z = sp * 0.35;
  // pompom flops behind every move
  const px = a.pomX.step(clamp(accF * 0.03 + lean * 1.2 - hx * 0.6, -1.2, 1.2), dt), pz = a.pomZ.step(clamp(-accS * 0.03 + hz * -0.8, -1.2, 1.2), dt);
  u.stalk1.rotation.set(px * 0.6, 0, pz * 0.6); u.stalk2.rotation.set(px, 0, pz);
  // eyes: blink, squint while vacuuming, wide when hit, X when spooked
  a.blink -= dt; a.wide = Math.max(0, a.wide - dt);
  const blinking = a.blink < 0.11; if (a.blink < 0) a.blink = 1.8 + Math.random() * 3.5;
  const ey = s.down ? 0 : blinking ? 0.12 : a.wide > 0 ? 1.55 : s.suck ? 0.55 : 1.25;
  for (const e of u.eyes) {
    e.w.visible = e.pupil.visible = !s.down; e.x.visible = !!s.down;
    e.w.scale.y += (ey - e.w.scale.y) * Math.min(1, dt * 30);
    e.pupil.scale.setScalar(a.wide > 0 ? 0.7 : 1); e.pupil.position.y = clamp(s.pitch * 0.04, -0.03, 0.03);
    e.pupil.visible = e.pupil.visible && !blinking;
  }
  u.mouth.scale.set(s.suck || a.wide > 0 ? 0.07 : 0.1, s.suck || a.wide > 0 ? 0.07 : 0.03, 0.02);
}

// ---------- creatures
export function creatureAnim() { return { phase: Math.random() * 6, wob: Math.random() * 6, lean: new Spring(50, 6), bang: 0 }; }
// st: flags from the snapshot (1 dizzy, 2 in a beam, 4 winding up, 8 swooping). cap: 0..1 how close to bagged.
export function animateCreature(m, a, x, y, z, st, cap, dt, t, mode = 'free') {
  const u = m.userData, s = u.s;
  if (mode === 'free') track(a, x, y, z, dt);
  const speed = mode === 'free' ? Math.hypot(a.vx, a.vz) : 0;
  const stunned = st & 1, sucked = st & 2, wind = st & 4, swoop = st & 8;
  a.wob += dt; a.phase += (u.ground ? Math.min(speed, 6) * 3.2 : 2) * dt + (mode === 'jar' ? dt * 3 : 0);
  const ph = a.phase, inner = u.inner;
  let sx = 1 + Math.sin(a.wob * 3) * 0.05, syy = 1 - Math.sin(a.wob * 3) * 0.05, sz = 1, rx = 0, rz = 0, py = 0;
  if (u.ground) {
    const amp = Math.min(1, speed / 1.5);
    if (u.legs.length) { u.legs[0].rotation.x = Math.sin(ph) * 0.9 * amp; u.legs[1].rotation.x = -Math.sin(ph) * 0.9 * amp; py = Math.abs(Math.sin(ph)) * 0.08 * s * amp; }
    if (u.tail.length) u.tail.forEach((seg, i) => { seg.rotation.y = Math.sin(ph * 0.8 - i * 0.9) * 0.55; seg.rotation.x = 0.2 + Math.sin(ph * 0.6 - i) * 0.15; });
    if (!u.legs.length) { // blob hops
      const hop = Math.abs(Math.sin(ph * 0.55 + 0.3));
      py = hop * 0.3 * s * Math.max(0.35, amp); syy = 0.78 + hop * 0.32; sx = 1.18 - hop * 0.22;
    }
    rx = -Math.min(0.3, speed * 0.06);
  }
  u.arms.forEach((arm, i) => { arm.rotation.x = Math.sin(ph + i * Math.PI) * 0.5 * (u.ground ? Math.min(1, speed / 1.5) : 0.6); });
  if (u.skirt) u.skirt.rotation.y = Math.sin(a.wob * 2.2) * 0.25;
  if (wind) { sx = 1.25; syy = 0.75; rz = Math.sin(t * 60) * 0.1; }
  if (swoop) { sz = 1.5; sx = 0.8; syy = 0.85; rx = -0.5; }
  if (stunned && !sucked) { rz = Math.sin(t * 5) * 0.3; rx = Math.sin(t * 3.7) * 0.15; u.arms.forEach((arm) => { arm.rotation.x = 0.8; }); }
  if (sucked) {
    // struggle in the beam: thrash, kick and flail, stretching toward the nozzle as it loses
    const k = Math.min(1, cap), f = 1 - k * 0.5;
    rz = Math.sin(t * 31 + x) * 0.45 * f; rx = Math.sin(t * 23) * 0.3 * f;
    u.arms.forEach((arm, i) => { arm.rotation.x = Math.sin(t * 40 + i * 2) * 1.3; arm.rotation.z = (i ? -1 : 1) * (0.6 + Math.sin(t * 33 + i) * 0.4); });
    u.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(t * 36 + i * 3) * 1.1; });
    u.tail.forEach((seg, i) => { seg.rotation.y = Math.sin(t * 30 - i) * 0.9; });
    sx = syy = 1 - k * 0.5; sz = 1.5 + k;
  }
  if (mode === 'jar') { // pressed against the glass, pounding now and then
    a.bang -= dt;
    if (a.bang < 0) a.bang = 0.8 + Math.random() * 1.8;
    const pound = a.bang < 0.35;
    u.arms.forEach((arm, i) => { arm.rotation.x = pound ? -1.6 + Math.sin(t * 28 + i * 3) * 0.5 : Math.sin(t * 3 + i) * 0.3; });
    rz = Math.sin(t * 2.3) * 0.12; py = Math.abs(Math.sin(t * 4)) * 0.04;
  }
  if (mode === 'sleep') { rz = Math.sin(t * 1.2) * 0.06; syy = 1 + Math.sin(t * 2) * 0.04; }
  inner.scale.set(sx, syy, sz); inner.rotation.set(rx, 0, rz); inner.position.y = py;
  u.stars.visible = !!stunned && mode === 'free'; u.stars.rotation.y += dt * 5;
  if (u.eL) {
    const blink = Math.sin(a.wob * 0.9 + x) > 0.985;
    const e = mode === 'sleep' ? 0.12 : stunned ? 0.35 : sucked ? (Math.sin(t * 9) > 0 ? 0.3 : 1.6) : blink ? 0.15 : 1.3;
    const target = (u.eyeBase / 1.3) * e;
    u.eL.scale.y += (target - u.eL.scale.y) * Math.min(1, dt * 20); u.eR.scale.y = u.eL.scale.y;
  }
  if (u.mouth) u.mouth.scale.y = (sucked ? 1.8 : wind ? 1.4 : 0.8) * s;
  return { stunned, sucked, wind };
}

// ---------- jars: tilt and slosh with motion; the creature inside bangs on the glass
export function jarAnim() { return { tiltX: new Spring(70, 5), tiltZ: new Spring(70, 5), slX: new Spring(40, 4), slZ: new Spring(40, 4), hop: new Spring(120, 8), next: 1 + Math.random() * 2, c: creatureAnim() }; }
export function animateJar(m, a, x, y, z, ry, crack, inZone, dt, t) {
  const u = m.userData;
  track(a, x, y, z, dt);
  const sy = Math.sin(ry), cy = Math.cos(ry);
  const lf = -(sy * a.ax + cy * a.az), ls = cy * a.ax - sy * a.az;
  // creatures rattle the jar more as it cracks
  a.next -= dt;
  if (a.next < 0) { const rage = 1 + crack / 25; a.next = (0.7 + Math.random() * 1.6) / rage; a.tiltX.v += (Math.random() - 0.5) * 5 * rage; a.tiltZ.v += (Math.random() - 0.5) * 5 * rage; a.hop.v += 1.2 * rage; }
  const tx = a.tiltX.step(clamp(lf * 0.03, -0.6, 0.6), dt), tz = a.tiltZ.step(clamp(-ls * 0.03, -0.6, 0.6), dt);
  u.body.rotation.set(tx, 0, tz);
  u.body.position.y = Math.max(0, a.hop.step(0, dt)) * 0.1;
  u.inside.position.set(a.slZ.step(clamp(-ls * 0.004, -0.06, 0.06), dt), 0, a.slX.step(clamp(lf * 0.004, -0.06, 0.06), dt));
  animateCreature(u.mini, a.c, 0, 0, 0, 0, 0, dt, t, inZone ? 'sleep' : 'jar');
  const level = crack >= 45 ? 8 : crack >= 30 ? 6 : crack >= 15 ? 4 : crack > 0 ? 2 : 0;
  u.cracks.children.forEach((c, i) => { c.visible = i < level; });
  u.glassM.emissiveIntensity = inZone ? 0.55 + Math.sin(t * 4) * 0.25 : 0.25;
}
