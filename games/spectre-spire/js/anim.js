// Spring-driven secondary motion for hunters, creatures and jars.
// Everything here moves whole parts (rotation, position, scale of groups); no mesh is deformed.
import * as THREE from 'three';
import { LEG, ARM } from './models.js?v=11';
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
// Feet are planted in the world and step to new spots with an arc (no sliding); legs and arms reach
// them with two-bone IK. The hips shift over the standing foot, the body turns with a damped spring
// while the head leads, both mitts stay on the vacuum, and a hit throws the figure over like a
// ragdoll before it springs back up. Only rigid parts turn and move.
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _down = new THREE.Vector3(0, -1, 0), _m = new THREE.Matrix4();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// aim a bone (which hangs along -y) so its tip points along dir (both in the parent's space)
function pointBone(bone, dir) { _q.setFromUnitVectors(_down, _w.copy(dir).normalize()); bone.quaternion.copy(_q); }
// classic two-bone IK in the upper bone's parent space. pole: which way the joint bends.
export function ik2(upper, lower, target, L1, L2, pole) {
  const o = upper.position;
  const v = _v.copy(target).sub(o);
  const d = Math.min(Math.max(v.length(), 0.02), L1 + L2 - 1e-3);
  v.normalize();
  const cosA = Math.min(1, Math.max(-1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const a = Math.acos(cosA);
  // bend plane: contains the target direction and the pole
  const axis = new THREE.Vector3().crossVectors(v, pole); if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0); axis.normalize();
  const upperDir = v.clone().applyAxisAngle(axis, -a);
  if (upperDir.dot(pole) < 0) upperDir.copy(v).applyAxisAngle(axis, a);
  pointBone(upper, upperDir);
  const elbow = upperDir.multiplyScalar(L1).add(o);
  const lowerDir = new THREE.Vector3().copy(target).sub(elbow).normalize();
  lowerDir.applyQuaternion(_q.copy(upper.quaternion).invert());
  pointBone(lower, lowerDir);
}

export function hunterAnim() {
  return { yaw: null, yawV: 0, lean: new Spring(55, 9), roll: new Spring(55, 9), headX: new Spring(90, 9), headZ: new Spring(90, 9), squash: new Spring(160, 11),
    tumble: new Spring(30, 6), tumbleSide: new Spring(30, 6), spin: new Spring(30, 5), pomX: new Spring(45, 3.2), pomZ: new Spring(45, 3.2),
    sway: new Spring(40, 9), drop: new Spring(80, 12), knock: 0, feet: null, swing: -1, blink: 2 + Math.random() * 3, wide: 0, air: false, wasDown: false };
}
export function kickHunter(a, dx, dz, yaw) {
  const f = -(Math.sin(yaw) * dx + Math.cos(yaw) * dz), side = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
  // shoved off balance: tip over in the direction of the hit, then the springs bring it back up
  a.tumble.v += -f * 7; a.tumbleSide.v += side * 7; a.spin.v += (side >= 0 ? 1 : -1) * 6; a.squash.v -= 4; a.headX.v += 8; a.pomX.v += 12; a.wide = 0.9; a.knock = 0.5;
}
const STEP_T = 0.24;
export function animateHunter(m, a, s, dt, t) {
  const u = m.userData;
  track(a, s.x, s.y, s.z, dt);
  // body yaw: critically damped toward where the player looks; the head makes up the rest
  if (a.yaw === null) a.yaw = s.yaw;
  const k = 90, dd = 2 * Math.sqrt(k);
  a.yawV += (wrap(s.yaw - a.yaw) * k - a.yawV * dd) * dt; a.yaw += a.yawV * dt;
  m.rotation.y = a.yaw;
  const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
  const fwd = -(sy * a.vx + cy * a.vz), side = cy * a.vx - sy * a.vz;
  const accF = -(sy * a.ax + cy * a.az), accS = cy * a.ax - sy * a.az;
  const speed = Math.hypot(a.vx, a.vz);
  const air = s.y > 0.06;
  // ---- planted feet in world space
  const rest = (sx) => ({ x: s.x + cy * sx * LEG.spread, z: s.z - sy * sx * LEG.spread });
  if (!a.feet) a.feet = [-1, 1].map((sx) => { const r = rest(sx); return { x: r.x, z: r.z, fx: r.x, fz: r.z, tx: r.x, tz: r.z, t: 1, lift: 0 }; });
  const lead = Math.min(0.2, 0.12 + speed * 0.02);
  if (!s.down && !air) {
    // only one foot swings at a time; the one furthest from where it should be goes first
    if (a.swing < 0) {
      let worst = -1, wd = 0;
      a.feet.forEach((f, i) => { const r = rest(i ? 1 : -1); const d = Math.hypot(r.x + a.vx * lead - f.x, r.z + a.vz * lead - f.z); if (d > wd) { wd = d; worst = i; } });
      const need = speed > 0.3 ? 0.16 : 0.12;
      if (worst >= 0 && wd > need) {
        const f = a.feet[worst], r = rest(worst ? 1 : -1);
        f.fx = f.x; f.fz = f.z; f.tx = r.x + a.vx * (lead + STEP_T * 0.6); f.tz = r.z + a.vz * (lead + STEP_T * 0.6); f.t = 0; a.swing = worst;
        f.dur = Math.max(0.14, STEP_T - speed * 0.02);
      }
    }
    if (a.swing >= 0) {
      const f = a.feet[a.swing];
      f.t = Math.min(1, f.t + dt / f.dur);
      const e = f.t * f.t * (3 - 2 * f.t); // ease in and out
      f.x = f.fx + (f.tx - f.fx) * e; f.z = f.fz + (f.tz - f.fz) * e;
      f.lift = Math.sin(f.t * Math.PI) * Math.min(0.14, 0.06 + speed * 0.025);
      if (f.t >= 1) { f.lift = 0; a.swing = -1; a.drop.v -= 0.5 * Math.min(1, speed / 2); a.headX.v += 0.8 * Math.min(1, speed / 2); a.pomX.v += 1.5 * Math.min(1, speed / 2); }
    }
  } else {
    // in the air or down: feet follow the body
    a.feet.forEach((f, i) => { const r = rest(i ? 1 : -1); f.x = r.x; f.z = r.z; f.lift = air ? 0.08 : 0; f.t = 1; }); a.swing = -1;
  }
  // ---- weight shift: hips slide toward the standing foot and dip a little mid-step
  const stance = a.swing >= 0 ? a.feet[1 - a.swing] : null;
  let shift = 0;
  if (stance) { const lx = cy * (stance.x - s.x) - sy * (stance.z - s.z); shift = lx * 0.45; }
  const sw = a.sway.step(shift, dt);
  const drop = a.drop.step(a.swing >= 0 ? -0.03 * Math.min(1, speed / 1.5) : 0, dt);
  u.hips.position.set(sw, LEG.hip + drop, 0);
  // body leans into motion and lags on starts and stops
  const lean = a.lean.step(clamp(fwd * 0.06 + accF * 0.02, -0.45, 0.45), dt);
  const roll = a.roll.step(clamp(-side * 0.04 - accS * 0.015 - sw * 1.2, -0.35, 0.35), dt);
  u.torso.rotation.set(-lean, 0, roll);
  // ---- falls: knocked over by a hit (springs back up), or down for good until revived
  if (s.down && !a.wasDown) { a.tumble.v += 6; }
  if (!s.down && a.wasDown) { a.tumble.v -= 3; a.squash.v += 4; } // pops back up with a wobble
  a.wasDown = !!s.down;
  a.knock = Math.max(0, a.knock - dt);
  const tb = a.tumble.step(s.down ? 1.5 : 0, dt), ts = a.tumbleSide.step(0, dt), spin = a.spin.step(0, dt);
  u.rig.rotation.set(clamp(tb, -1.6, 1.6), spin, clamp(ts, -1.2, 1.2));
  u.rig.position.y = Math.abs(clamp(tb, -1.6, 1.6)) > 1 ? 0.12 : 0;
  u.head.visible = !s.down; // the head is a loose item while down
  // ---- legs: IK from each hip joint to its planted foot (converted into hip space)
  m.updateMatrixWorld(true);
  _m.copy(u.hips.matrixWorld).invert();
  const pole = new THREE.Vector3(0, 0, -1); // knees bend forward
  const limp = Math.min(1, (Math.abs(tb) + Math.abs(ts)) * 1.5); // tipping over: legs go loose instead of reaching the floor
  u.legs.forEach((L, i) => {
    const f = a.feet[i];
    const target = new THREE.Vector3(f.x, s.y + f.lift + LEG.foot + 0.02, f.z).applyMatrix4(_m);
    if (limp > 0) target.lerp(new THREE.Vector3(L.sx * (0.16 + limp * 0.08), -0.44, -0.12 - 0.1 * Math.sin(t * 3 + i)), limp);
    ik2(L.thigh, L.shin, target, LEG.thigh, LEG.shin, pole);
    // keep the boot flat on the floor
    L.foot.quaternion.copy(L.thigh.quaternion).multiply(L.shin.quaternion).invert();
  });
  // ---- arms: both mitts ride the vacuum, which aims where the player looks
  u.gun.rotation.set(clamp(s.pitch, -0.9, 0.8) + lean * 0.5, 0, 0);
  if (s.suck) u.gun.position.x = 0.1 + Math.sin(t * 55) * 0.008;
  u.torso.updateMatrixWorld(true);
  const tInv = new THREE.Matrix4().copy(u.torso.matrixWorld).invert();
  const grips = [u.gripL, u.gripR];
  u.arms.forEach((A, i) => {
    const tw = grips[i].getWorldPosition(new THREE.Vector3()).applyMatrix4(tInv);
    const elbowPole = new THREE.Vector3(A.sx * 0.8, -0.4, 0.5).normalize(); // elbows out and back
    if (s.down) { pointBone(A.upper, new THREE.Vector3(A.sx, -0.3, -0.4)); A.fore.quaternion.identity(); }
    else ik2(A.upper, A.fore, tw, ARM.upper, ARM.fore + 0.03, elbowPole);
  });
  // ---- head: leads the turn, looks up and down with the aim, nods on footfalls
  const hx = a.headX.step(clamp(lean * 0.6 + accF * 0.02 + s.pitch * 0.55, -0.7, 0.7), dt);
  const hz = a.headZ.step(clamp(-roll * 1.2 + accS * 0.015, -0.5, 0.5), dt);
  u.neck.rotation.set(hx, clamp(wrap(s.yaw - a.yaw), -0.9, 0.9), hz);
  // landing squash
  if (a.air && !air) { a.squash.v -= 5 + Math.min(5, Math.abs(a.vy) * 0.5); a.pomX.v += 8; }
  a.air = air;
  const sq = a.squash.step(air ? clamp(a.vy * 0.02, -0.1, 0.12) : 0, dt);
  u.rig.scale.set(1 - sq * 0.3, 1 + sq, 1 - sq * 0.3);
  // pompom flops behind every move
  const px = a.pomX.step(clamp(accF * 0.03 + lean * 1.2 - hx * 0.6, -1.2, 1.2), dt), pz = a.pomZ.step(clamp(-accS * 0.03 + hz * -0.8, -1.2, 1.2), dt);
  u.stalk1.rotation.set(px * 0.6, 0, pz * 0.6); u.stalk2.rotation.set(px, 0, pz);
  // eyes and jaw
  a.blink -= dt; a.wide = Math.max(0, a.wide - dt);
  const blinking = a.blink < 0.11; if (a.blink < 0) a.blink = 1.8 + Math.random() * 3.5;
  const ey = blinking ? 0.12 : a.wide > 0 ? 1.55 : s.suck ? 0.55 : 1.2;
  for (const e of u.eyes) {
    e.w.scale.y += (ey - e.w.scale.y) * Math.min(1, dt * 30);
    e.pupil.scale.setScalar(a.wide > 0 ? 0.7 : 1); e.pupil.position.y = clamp(s.pitch * 0.04, -0.03, 0.03);
    e.pupil.visible = !blinking;
  }
  u.jaw.rotation.x = a.wide > 0 ? 0.5 : s.suck ? 0.25 + Math.sin(t * 20) * 0.05 : 0.02;
}

// ---------- local test helper: sample a hunter's figure over time (used by the animation strip test)
export function stepFigure(m, a, s, dt, t) { animateHunter(m, a, s, dt, t); }

// ---------- creatures: each kind has its own gait and a readable wind-up before it attacks
export function creatureAnim() { return { phase: Math.random() * 6, wob: Math.random() * 6, sx: 1, sy: 1, sz: 1, rx: 0, rz: 0, py: 0, arm: [0, 0], armZ: [0, 0], leg: [0, 0], eye: 1, roll: new Spring(40, 7) }; }
const ease = (cur, tgt, dt, r = 12) => cur + (tgt - cur) * Math.min(1, dt * r);
// st: flags from the snapshot (1 dizzy, 2 in a beam, 4 winding up, 8 lunging, 32 asleep). cap: 0..1 how close to bagged.
export function animateCreature(m, a, x, y, z, st, cap, dt, t, mode = 'free') {
  const u = m.userData, s = u.s, kind = u.kind;
  track(a, x, y, z, dt);
  const speed = Math.hypot(a.vx, a.vz);
  const stunned = st & 1, sucked = st & 2, wind = st & 4, swoop = st & 8, sleep = (st & 32) || mode === 'sleep';
  a.wob += dt;
  const gait = kind === 'imp' ? 4.6 : kind === 'brute' || kind === 'horn' ? 2.0 : kind === 'boss' ? 1.6 : 3;
  a.phase += (u.ground ? Math.min(speed, 6) * gait : 1.6) * dt;
  const ph = a.phase, amp = Math.min(1, speed / 1.4);
  let sx = 1 + Math.sin(a.wob * 2.4) * 0.03, sy = 1 - Math.sin(a.wob * 2.4) * 0.03, sz = 1, rx = 0, rz = 0, py = 0;
  const arm = [0, 0], armZ = [0, 0], leg = [0, 0];
  if (u.ground) {
    if (u.legs.length) { leg[0] = Math.sin(ph) * 0.9 * amp; leg[1] = -Math.sin(ph) * 0.9 * amp; }
    if (kind === 'imp') { py = Math.abs(Math.sin(ph)) * 0.1 * s * amp; rx = -0.25 * amp; arm[0] = -Math.sin(ph) * 0.7 * amp; arm[1] = Math.sin(ph) * 0.7 * amp; } // skitters, leaning in
    else if (kind === 'blob') { const hop = Math.abs(Math.sin(ph * 0.55 + 0.3)); py = hop * 0.3 * s * Math.max(0.3, amp); sy = 0.8 + hop * 0.3; sx = 1.16 - hop * 0.2; }
    else { // heavy lumber: rolls side to side and drops its weight on each step, knuckles swinging
      rz = Math.sin(ph) * 0.14 * amp; py = -Math.abs(Math.cos(ph)) * 0.05 * s * amp; rx = -0.12 * amp;
      arm[0] = Math.sin(ph) * 0.45 * amp; arm[1] = -Math.sin(ph) * 0.45 * amp;
    }
    if (u.tail.length) u.tail.forEach((seg, i) => { seg.rotation.y = Math.sin(ph * 0.8 - i * 0.9) * (0.3 + 0.4 * amp); seg.rotation.x = 0.2 + Math.sin(ph * 0.6 - i) * 0.15; });
  } else {
    // ghosts drift: bob, and bank into their turns
    py = Math.sin(a.wob * 1.7) * 0.06 * s;
    const side = Math.cos(m.rotation.y) * a.vx - Math.sin(m.rotation.y) * a.vz;
    rz = a.roll.step(clamp(-side * 0.12, -0.35, 0.35), dt); rx = -Math.min(0.3, speed * 0.08);
    arm[0] = arm[1] = Math.sin(a.wob * 2.2) * 0.4;
  }
  if (u.skirt) u.skirt.rotation.y = Math.sin(a.wob * 2.2) * 0.25;
  // wind-up telegraphs (each kind reads differently)
  if (wind) {
    const sh = Math.sin(t * 50) * 0.06;
    if (kind === 'imp') { sy = 0.7; sx = 1.18; rx = 0.25; rz = sh * 2; arm[0] = arm[1] = 1.2; py = -0.04 * s; } // crouches, coiled, shaking
    else if (kind === 'blob') { const p = 1.25 + Math.sin(t * 14) * 0.06; sx = p; sy = p * 0.95; sz = p; } // swells up
    else if (u.ground) { arm[0] = arm[1] = -2.7; armZ[0] = 0.25; armZ[1] = -0.25; rx = 0.22; rz = sh; } // brute: fists high overhead
    else { sx = 1.3; sy = 1.3; sz = 1.3; rz = sh * 2; } // ghosts puff up (and flush red in the view)
  }
  if (swoop) {
    if (u.ground && kind !== 'blob') { arm[0] = arm[1] = 0.9; rx = -0.45; sz = 1.15; } // slam / lunge
    else { sz = 1.45; sx = 0.82; sy = 0.86; rx = -0.5; }
  }
  if (stunned && !sucked) { rz = Math.sin(t * 5) * 0.3; rx = Math.sin(t * 3.7) * 0.15; arm[0] = arm[1] = 0.8; }
  if (sleep) { rx = 0.35; sy = 0.86 + Math.sin(t * 1.6) * 0.03; sx = 1.06; rz = Math.sin(t * 0.8) * 0.04; arm[0] = arm[1] = 0.9; leg[0] = leg[1] = 0; py = -0.05 * s; }
  if (sucked) {
    // struggles in the beam: thrash and flail, stretching toward the nozzle as it loses
    const k = Math.min(1, cap), f = 1 - k * 0.5;
    rz = Math.sin(t * 31 + x) * 0.45 * f; rx = Math.sin(t * 23) * 0.3 * f;
    arm[0] = Math.sin(t * 40) * 1.3; arm[1] = Math.sin(t * 40 + 2) * 1.3; armZ[0] = 0.6 + Math.sin(t * 33) * 0.4; armZ[1] = -(0.6 + Math.sin(t * 34) * 0.4);
    leg[0] = Math.sin(t * 36) * 1.1; leg[1] = Math.sin(t * 36 + 3) * 1.1;
    u.tail.forEach((seg, i) => { seg.rotation.y = Math.sin(t * 30 - i) * 0.9; });
    sx = sy = 1 - k * 0.5; sz = 1.5 + k;
  }
  // everything eases toward its pose: no snapping between states (thrashing is fast on purpose)
  const r = sucked || wind ? 30 : 12;
  a.sx = ease(a.sx, sx, dt, r); a.sy = ease(a.sy, sy, dt, r); a.sz = ease(a.sz, sz, dt, r);
  a.rx = ease(a.rx, rx, dt, r); a.rz = ease(a.rz, rz, dt, r); a.py = ease(a.py, py, dt, 20);
  u.inner.scale.set(a.sx, a.sy, a.sz); u.inner.rotation.set(a.rx, 0, a.rz); u.inner.position.y = a.py;
  u.arms.forEach((ar, i) => { a.arm[i] = ease(a.arm[i] || 0, arm[i % 2], dt, r); a.armZ[i] = ease(a.armZ[i] || 0, armZ[i % 2], dt, r); ar.rotation.x = a.arm[i]; if (u.ground && kind !== 'blob') ar.rotation.z = (i ? -1 : 1) * 0.3 + a.armZ[i]; });
  u.legs.forEach((lg, i) => { a.leg[i] = ease(a.leg[i] || 0, leg[i], dt, 25); lg.rotation.x = a.leg[i]; });
  u.stars.visible = !!stunned; u.stars.rotation.y += dt * 5;
  if (u.eL) {
    const blink = Math.sin(a.wob * 0.9 + x) > 0.985;
    const e = sleep ? 0.08 : stunned ? 0.35 : sucked ? (Math.sin(t * 9) > 0 ? 0.3 : 1.6) : blink ? 0.15 : wind ? 0.8 : 1.3;
    a.eye = ease(a.eye, (u.eyeBase / 1.3) * e, dt, 20);
    u.eL.scale.y = a.eye; u.eR.scale.y = a.eye;
  }
  if (u.mouth) u.mouth.scale.y = (sucked ? 1.8 : wind ? 1.6 : 0.8) * s;
  return { stunned, sucked, wind, sleep };
}
