// The visible screen, including browser bars and phones that report a desktop-width layout.
window.View = (() => {
  const V = { w: innerWidth, h: innerHeight, left: 0, top: 0, scale: 1 };
  const root = document.documentElement;
  const match = q => { try { return window.matchMedia && matchMedia(q).matches; } catch { return false; } };
  let key = '', listeners = [];
  function update() {
    const vv = window.visualViewport;
    let w = innerWidth || root.clientWidth, h = innerHeight || root.clientHeight, left = 0, top = 0;
    if (vv && vv.width > 0 && vv.height > 0) {
      w = vv.width; h = vv.height;
      left = Math.max(0, vv.offsetLeft || 0); top = Math.max(0, vv.offsetTop || 0);
    }

    const ua = navigator.userAgent || '';
    const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
    const touch = match('(pointer: coarse)') || (mobile && (navigator.maxTouchPoints > 0 || match('(any-pointer: coarse)')));
    let scale = 1;
    if (touch) {
      const portrait = h >= w;
      const sw = screen.width || 0, sh = screen.height || 0;
      const device = sw && sh ? (portrait ? Math.min(sw, sh) : Math.max(sw, sh)) : 0;
      const phone = sw && sh ? Math.min(sw, sh) : 0;
      // Desktop-site mode and zoomed-out pages: the layout is much wider than the phone itself.
      if (device && phone <= 700 && w / device >= 1.25) {
        scale = w / device;
      } else if (portrait && w >= 700 && h / w >= 1.65) {
        // A very tall, wide touch portrait is a phone even when the screen size is reported as wide too.
        scale = w / 400;
      }
      if (scale > 1 && !portrait) scale = Math.min(scale, Math.max(1, h / 340));
      scale = Math.max(1, Math.min(4, scale));
      if (scale < 1.12) scale = 1;
    }
    V.w = w; V.h = h; V.left = left; V.top = top; V.scale = scale;
    const lw = w / scale, lh = h / scale;
    const next = [w, h, left, top, scale].map(n => Math.round(n * 100) / 100).join(',');
    const set = (k, v) => root.style.setProperty(k, v);
    set('--vx', left + 'px'); set('--vy', top + 'px');
    set('--vw', w + 'px'); set('--vh', h + 'px');
    set('--lw', lw + 'px'); set('--lh', lh + 'px');
    set('--ui', String(scale));
    set('--cx', (left + 8 * scale) + 'px');
    const c = root.classList;
    c.toggle('scaled', scale > 1);
    c.toggle('narrow', lw <= 700);
    c.toggle('wide', lw >= 900);
    c.toggle('midwide', lw < 900);
    c.toggle('short', lh <= 480);
    c.toggle('compact', lh <= 720);
    c.toggle('landchart', lw >= 620 && lh <= 480);
    if (next !== key) { const first = !key; key = next; if (!first) for (const f of listeners) f(); }
  }
  V.update = update;
  V.onChange = f => listeners.push(f);
  update();
  let queued = false;
  const queue = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; update(); }); };
  addEventListener('resize', queue);
  addEventListener('orientationchange', () => { queue(); setTimeout(update, 250); });
  addEventListener('pageshow', queue);
  addEventListener('scroll', queue, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) queue(); });
  if (window.visualViewport) {
    visualViewport.addEventListener('resize', queue);
    visualViewport.addEventListener('scroll', queue);
  }
  return V;
})();
