// Bits several concepts share: text sprites, tap detection, ship hit flash, mini-map canvas.
import { THREE } from './stage.js';

export function labelSprite(text, color = '#ffd23f', size = 1.1) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.font = '900 92px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 12; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(text, 64, 68);
  g.fillStyle = color; g.fillText(text, 64, 68);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(size, size, 1); sp.renderOrder = 10;
  return sp;
}

// Calls onTap(x, y) for short, still presses (so a drag to orbit is not a tap); onDrag(dx, dy) while dragging.
export function tapper(canvas, onTap, onDrag) {
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false }; canvas.setPointerCapture?.(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!down) return;
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) down.moved = true;
    if (down.moved && onDrag) onDrag(e.clientX - down.lx, e.clientY - down.ly);
    down.lx = e.clientX; down.ly = e.clientY;
  });
  canvas.addEventListener('pointerup', (e) => { if (down && !down.moved) onTap(e.clientX, e.clientY); down = null; });
  canvas.addEventListener('pointercancel', () => { down = null; });
}

export function flashShip(stage, ship, color = 0xff3a10) {
  const mats = []; ship.traverse((o) => { if (o.isMesh && o.material && o.material.emissive) mats.push([o.material, o.material.emissive.clone(), o.material.emissiveIntensity]); });
  const c = new THREE.Color(color);
  return stage.tween(0.45, (t) => mats.forEach(([m, e0, i0]) => { m.emissive.copy(e0).lerp(c, 1 - t); m.emissiveIntensity = i0 + (1 - t) * 2; }), { done: () => mats.forEach(([m, e0, i0]) => { m.emissive.copy(e0); m.emissiveIntensity = i0; }) });
}

// Mini map: a small code-drawn board. cells: array of {fill, dot} per cell.
export function miniMap(host, n, m = n, px = 88) {
  const wrap = document.createElement('div'); wrap.className = 'mini';
  const cv = document.createElement('canvas'), dpr = Math.min(2, devicePixelRatio || 1);
  cv.width = px * dpr; cv.height = Math.round(px * m / n) * dpr; cv.style.width = px + 'px'; cv.style.height = Math.round(px * m / n) + 'px';
  const cap = document.createElement('div');
  wrap.append(cap, cv); host.appendChild(wrap);
  const g = cv.getContext('2d');
  return {
    el: wrap,
    draw(label, labelColor, cellFn) {
      cap.innerHTML = label; cap.style.color = labelColor;
      const s = cv.width / n; g.clearRect(0, 0, cv.width, cv.height);
      for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
        const c = cellFn(x, y) || {};
        g.fillStyle = c.fill || 'rgba(80,110,170,.25)'; g.fillRect(x * s + 1, y * s + 1, s - 2, s - 2);
        if (c.dot) { g.fillStyle = c.dot; g.beginPath(); g.arc(x * s + s / 2, y * s + s / 2, s * 0.26, 0, Math.PI * 2); g.fill(); }
        if (c.x) { g.strokeStyle = c.x; g.lineWidth = 2 * dpr; g.beginPath(); g.moveTo(x * s + s * .25, y * s + s * .25); g.lineTo(x * s + s * .75, y * s + s * .75); g.moveTo(x * s + s * .75, y * s + s * .25); g.lineTo(x * s + s * .25, y * s + s * .75); g.stroke(); }
      }
    },
    show(v) { wrap.style.display = v ? '' : 'none'; },
  };
}
