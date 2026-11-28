// Touch (left stick, right drag to look, big buttons) and desktop (WASD, mouse with pointer lock).
import { T } from './config.js?v=11';
export function createInput({ canvas, stickZone, lookZone, stickEl, knobEl, buttons, onPause, settings }) {
  const s = { mx: 0, my: 0, lookDx: 0, lookDy: 0, suck: false, sprint: false, stickMag: 0, touch: false, locked: false, enabled: false };
  const edges = { grab: false, skill: false, jump: false, guide: false, use: false };
  const keys = new Set();
  let stick = null, look = null;

  // ---- touch stick: appears under the thumb, stays live if the thumb slides off
  // R is the stick base; the sprint ring sits farther out (T.sprintRing × R, ~2.2). Walk inside it, run past it.
  const R = 56;
  const safeN = (prop) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(prop)) || 0;
  // shrink only if even a fully inset ring would go off a tiny screen; 390×844 and 844×390 keep the full 2.2×
  const stickRingR = () => {
    const want = T.sprintRing * R;
    const room = Math.min(window.innerWidth, window.innerHeight) / 2 - 16;
    return Math.min(want, Math.max(R * 1.15, room));
  };
  const clampStick = (x, y) => {
    const r = stickRingR();
    const m = r + 8;
    const minX = m + safeN('--safe-l'), maxX = window.innerWidth - m - safeN('--safe-r');
    const minY = m + safeN('--safe-t'), maxY = window.innerHeight - m - safeN('--safe-b');
    return { x: Math.round(Math.min(Math.max(x, minX), Math.max(minX, maxX))), y: Math.round(Math.min(Math.max(y, minY), Math.max(minY, maxY))), r };
  };
  const placeStick = (x, y) => {
    const p = clampStick(x, y);
    const ringEl = stickEl.querySelector('#sprintRing');
    if (ringEl) {
      ringEl.style.width = (p.r * 2) + 'px';
      ringEl.style.height = (p.r * 2) + 'px';
      ringEl.style.marginLeft = -p.r + 'px';
      ringEl.style.marginTop = -p.r + 'px';
    }
    stickEl.style.left = p.x + 'px';
    stickEl.style.top = p.y + 'px';
    s.ringMul = p.r / R;
    return p;
  };
  stickZone.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || stick) return;
    s.touch = true; e.preventDefault();
    const p = placeStick(e.clientX, e.clientY);
    stick = { id: e.pointerId, x0: p.x, y0: p.y, r: p.r };
    stickZone.setPointerCapture(e.pointerId);
    stickEl.classList.add('on');
    knobEl.style.transform = 'translate(-50%,-50%)';
  });
  stickZone.addEventListener('pointermove', (e) => {
    if (!stick || e.pointerId !== stick.id) return;
    let dx = e.clientX - stick.x0, dy = e.clientY - stick.y0;
    const l = Math.hypot(dx, dy);
    const ringR = stick.r || stickRingR();
    const ringMul = ringR / R;
    s.ringMul = ringMul;
    s.stickMag = l / R; // 1 = stick rim, ringMul (~2.2) = the outer run circle
    const walk = l > R ? R / l : 1;
    s.mx = (dx / R) * walk; s.my = (-dy / R) * walk;
    const vis = l > ringR ? ringR / l : 1;
    const vx = dx * vis, vy = dy * vis;
    stickEl.classList.toggle('edge', s.stickMag >= ringMul);
    knobEl.style.transform = `translate(calc(-50% + ${vx}px), calc(-50% + ${vy}px))`;
  });
  const endStick = (e) => { if (!stick || e.pointerId !== stick.id) return; stick = null; s.mx = 0; s.my = 0; s.sprint = false; s.stickMag = 0; stickEl.classList.remove('on', 'sprint', 'edge'); };
  stickZone.addEventListener('pointerup', endStick); stickZone.addEventListener('pointercancel', endStick);

  // ---- touch look: drag anywhere on the right side
  lookZone.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') { if (s.enabled && !s.locked && !s.touch) canvas.requestPointerLock?.(); return; }
    if (look) return;
    s.touch = true; e.preventDefault();
    look = { id: e.pointerId, x: e.clientX, y: e.clientY };
    lookZone.setPointerCapture(e.pointerId);
  });
  lookZone.addEventListener('pointermove', (e) => {
    if (!look || e.pointerId !== look.id) return;
    const ts = Math.min(4, Math.max(0.2, settings.sensTouch ?? settings.sens ?? 1));
    s.lookDx += (e.clientX - look.x) * 0.0055 * ts; s.lookDy += (e.clientY - look.y) * 0.0055 * ts;
    look.x = e.clientX; look.y = e.clientY;
  });
  const endLook = (e) => { if (look && e.pointerId === look.id) look = null; };
  lookZone.addEventListener('pointerup', endLook); lookZone.addEventListener('pointercancel', endLook);

  // ---- on-screen buttons (also clickable with a mouse when the pointer is free)
  const hold = (el, on, off) => {
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); el.classList.add('down'); on(); });
    const up = (e) => { e.stopPropagation(); el.classList.remove('down'); off && off(); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  };
  hold(buttons.suck, () => { s.suck = true; }, () => { s.suck = false; });
  hold(buttons.grab, () => { edges.grab = true; });
  hold(buttons.skill, () => { edges.skill = true; });
  hold(buttons.jump, () => { edges.jump = true; });
  hold(buttons.guide, () => { edges.guide = true; });
  if (buttons.use) hold(buttons.use, () => { edges.use = true; });

  // ---- desktop
  let mouseSuck = false;
  document.addEventListener('pointerlockchange', () => {
    s.locked = document.pointerLockElement === canvas;
    if (!s.locked) { mouseSuck = false; if (s.enabled && !s.touch) onPause(); }
  });
  document.addEventListener('mousemove', (e) => {
    if (!s.locked) return;
    const ms = Math.min(2.5, Math.max(0.2, settings.sensMouse ?? settings.sens ?? 1));
    s.lookDx += e.movementX * 0.0022 * ms; s.lookDy += e.movementY * 0.0022 * ms;
  });
  canvas.addEventListener('mousedown', (e) => {
    if (!s.locked) return;
    if (e.button === 0) mouseSuck = true;
    if (e.button === 2) edges.grab = true;
  });
  document.addEventListener('mouseup', (e) => { if (e.button === 0) mouseSuck = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('keydown', (e) => {
    if (!s.enabled || e.target.tagName === 'INPUT') return;
    const k = e.code;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(k)) e.preventDefault();
    if (e.repeat) return;
    keys.add(k);
    if (k === 'KeyM') edges.grab = true;
    if (k === 'KeyE') edges.use = true;
    if (k === 'KeyQ' || k === 'KeyF') edges.skill = true;
    if (k === 'Space') edges.jump = true;
    if (k === 'KeyG' || k === 'Tab') edges.guide = true;
    if (k === 'Escape' || k === 'KeyP') onPause();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); mouseSuck = false; s.suck = false; });

  return {
    state: s,
    sample() {
      let mx = s.mx, my = s.my;
      if (keys.size) {
        const kx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
        const ky = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
        if (kx || ky) { const l = Math.hypot(kx, ky); mx = kx / l; my = ky / l; }
      }
      const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');
      const out = { mx, my, lookDx: s.lookDx, lookDy: s.lookDy * (settings.invertY ? -1 : 1), suck: s.suck || mouseSuck || keys.has('KeyR'),
        stickMag: s.stickMag || 0, ringMul: s.ringMul || T.sprintRing, runBtn: !!shift, shift, ...edges };
      s.lookDx = 0; s.lookDy = 0;
      edges.grab = edges.skill = edges.jump = edges.guide = edges.use = false;
      return out;
    },
    reset() { s.mx = s.my = 0; s.suck = false; s.sprint = false; s.stickMag = 0; s.ringMul = T.sprintRing; mouseSuck = false; keys.clear(); stick = null; look = null; stickEl.classList.remove('on', 'sprint', 'edge'); },
    placeStick, clampStick, stickRingR,
    unlock() { if (document.pointerLockElement) document.exitPointerLock(); },
  };
}
