'use strict';
/* Multi-Take Video: one continuous overdub session. No server, no login. */
(function () {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const MAX = 6, EXPORT_PX = 960;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fmt = (s) => { s = Math.max(0, s || 0); const m = Math.floor(s / 60); return m + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };

  /* ---------- settings + state ---------- */
  const S = { layout: 1, layoutManual: false, bpm: 100, countIn: 1, click: 0, latency: null, facing: 'user', bvol: 80, bmute: false, bloop: 1, exMode: 'grid' };
  const takes = [];            // {id,n,blob,mime,dur,nudge,vol,mute,facing,overdub,vid,url,buf,env,onset,gain}
  const backing = { blob: null, name: '', buf: null, gain: null };
  let sel = 0;
  let mode = 'idle';           // idle | countin | recording | playing | exporting
  const tr = { T0: 0, pausedAt: 0, retake: -1 };
  let ctx = null, bus, comp, master, metroGain, exportDest = null;
  let srcs = [], clicks = [], clickTimer = 0;
  let stream = null, liveVid = null, recorder = null, rec = null, cancelFlag = false;
  let wakeLock = null;
  const sessions = [];         // timing log for tests / debugging
  let lastExport = null;
  const hidden = $('#hiddenVideos');

  /* ---------- IndexedDB ---------- */
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('multitake-video', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('blobs'); r.result.createObjectStore('meta'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function idb(store, mode_, fn) {
    const d = await db();
    return new Promise((res, rej) => {
      const tx = d.transaction(store, mode_); const st = tx.objectStore(store); const rq = fn(st);
      tx.oncomplete = () => res(rq && rq.result); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error);
    });
  }
  const dbPut = (s, k, v) => idb(s, 'readwrite', (st) => st.put(v, k));
  const dbGet = (s, k) => idb(s, 'readonly', (st) => st.get(k));
  const dbDel = (s, k) => idb(s, 'readwrite', (st) => st.delete(k));
  let saveT = 0;
  function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 250); }
  async function saveNow() {
    const state = { S, sel, takes: takes.map((t) => ({ id: t.id, mime: t.mime, dur: t.dur, nudge: t.nudge, vol: t.vol, mute: t.mute, facing: t.facing, overdub: t.overdub })), backing: backing.blob ? { name: backing.name } : null };
    try { await dbPut('meta', 'state', state); } catch (e) { console.warn('save failed', e); }
  }

  /* ---------- audio engine ---------- */
  function ensureCtx() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
      bus = ctx.createGain();
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -8; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.005; comp.release.value = 0.15;
      master = ctx.createGain(); master.gain.value = 0.9;
      bus.connect(comp); comp.connect(master); master.connect(ctx.destination);
      metroGain = ctx.createGain(); metroGain.gain.value = 0.5; metroGain.connect(ctx.destination); // click never goes to the export mix
      backing.gain = ctx.createGain(); backing.gain.connect(bus); applyBackingGain();
      takes.forEach(takeGain);
    }
    return ctx.state === 'running' ? Promise.resolve() : ctx.resume();
  }
  function takeGain(t) {
    if (!ctx) return null;
    if (!t.gain) { t.gain = ctx.createGain(); t.gain.connect(bus); }
    t.gain.gain.value = t.mute ? 0 : t.vol;
    return t.gain;
  }
  function applyGain(t) { if (t.gain) t.gain.gain.setTargetAtTime(t.mute ? 0 : t.vol, ctx.currentTime, 0.01); }
  function applyBackingGain() { if (backing.gain) backing.gain.gain.setTargetAtTime(S.bmute ? 0 : S.bvol / 100, ctx.currentTime, 0.01); }
  function autoLat() { const c = ctx; const base = c ? (c.baseLatency || 0) + (c.outputLatency || 0) : 0.03; return Math.round(clamp(base * 1000 + 35, 40, 400)); }
  const latMs = () => { if (S.latency != null) return S.latency; if (!S.autoLat && ctx) S.autoLat = autoLat(); return S.autoLat || 60; };   // auto value is frozen so old takes do not shift
  const latOf = (t) => (t.overdub ? latMs() : 0);
  const eff = (t) => t.nudge - latOf(t);   // ms: where this take's file time 0 sits on the shared timeline

  async function decode(blob) {
    const ab = await blob.arrayBuffer();
    const oc = new OfflineAudioContext(1, 1, 48000);   // decoding does not need a running AudioContext
    return oc.decodeAudioData(ab);
  }
  function envelope(buf) {
    const d = buf.getChannelData(0), hop = Math.floor(buf.sampleRate * 0.05), n = Math.ceil(d.length / hop), out = new Float32Array(n);
    for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = i * hop; j < Math.min(d.length, (i + 1) * hop); j += 4) { s += d[j] * d[j]; c++; } out[i] = Math.sqrt(s / Math.max(1, c)); }
    return out;
  }
  function detectOnset(buf) {      // first loud transient, in seconds (null if silent)
    const d = buf.getChannelData(0), w = Math.max(1, Math.floor(buf.sampleRate * 0.005)), n = Math.min(Math.floor(d.length / w), Math.floor(10 / 0.005));
    const r = new Float32Array(n); let peak = 0;
    for (let i = 0; i < n; i++) { let s = 0; for (let j = i * w; j < (i + 1) * w; j++) s += d[j] * d[j]; r[i] = Math.sqrt(s / w); if (r[i] > peak) peak = r[i]; }
    if (peak < 0.01) return null;
    const thr = Math.max(0.3 * peak, 0.01);
    for (let i = 0; i < n; i++) if (r[i] >= thr) return Math.max(0, (i - 1) * 0.005);
    return null;
  }

  /* ---------- take objects ---------- */
  async function hydrate(t) {
    t.url = URL.createObjectURL(t.blob);
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = t.url; t.vid = v; hidden.appendChild(v);
    try { t.buf = await decode(t.blob); t.dur = t.buf.duration; t.env = envelope(t.buf); t.onset = detectOnset(t.buf); }
    catch (e) { console.warn('decode failed', e); t.buf = null; t.env = new Float32Array(0); t.onset = null; }
    await new Promise((res) => { if (v.readyState >= 2) return res(); v.onloadeddata = res; v.onerror = res; setTimeout(res, 3000); });
    // MediaRecorder files have no duration header: force the browser to learn it so seeking works
    if (!isFinite(v.duration)) {
      await new Promise((res) => { const done = () => { v.onseeked = null; v.currentTime = 0; res(); }; v.onseeked = done; v.currentTime = 1e7; setTimeout(done, 1500); });
    }
    if (ctx) takeGain(t);
  }
  function disposeTake(t) {
    try { t.vid.pause(); t.vid.removeAttribute('src'); t.vid.load(); t.vid.remove(); URL.revokeObjectURL(t.url); } catch (e) {}
    try { t.gain && t.gain.disconnect(); } catch (e) {}
  }
  function newId() { return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ---------- scheduling ---------- */
  function stopSources() { srcs.forEach((s) => { try { s.stop(); } catch (e) {} try { s.disconnect(); } catch (e) {} }); srcs = []; }
  function sched(buf, node, startAt, loop, id) {
    const now = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = loop; s.connect(node);
    let when = startAt, off = 0;
    if (startAt < now + 0.002) {
      off = now + 0.002 - startAt; when = now + 0.002;
      if (loop) off %= buf.duration; else if (off >= buf.duration) return { id, startAt, skipped: true };
    }
    s.start(when, off); srcs.push(s);
    return { id, startAt, when, off };
  }
  // every take and the backing track start from ONE shared time T0 (AudioContext clock)
  function startSources(T0, exclude) {
    stopSources();
    const out = [];
    takes.forEach((t) => { if (t !== exclude && t.buf) out.push(sched(t.buf, takeGain(t), T0 + eff(t) / 1000, false, t.id)); });
    if (backing.buf) out.push(sched(backing.buf, backing.gain, T0, !!S.bloop, 'backing'));
    return out;
  }
  function total() {
    let m = 0; takes.forEach((t) => { m = Math.max(m, eff(t) / 1000 + (t.dur || 0)); });
    if (!takes.length && backing.buf) m = backing.buf.duration;
    return Math.max(0, m);
  }
  function tNow() { return mode === 'idle' ? tr.pausedAt : ctx ? ctx.currentTime - tr.T0 : 0; }

  /* ---------- metronome ---------- */
  function click(when, accent) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = accent ? 1600 : 1000;
    g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(0.9, when + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
    o.connect(g); g.connect(metroGain); o.start(when); o.stop(when + 0.08); clicks.push(o);
  }
  function stopClicks() { clicks.forEach((o) => { try { o.stop(); } catch (e) {} }); clicks = []; clearInterval(clickTimer); clickTimer = 0; }
  function clickLoop(T0) {
    const spb = 60 / S.bpm; let n = 0;
    const tick = () => { while (T0 + n * spb < ctx.currentTime + 0.3) { click(T0 + n * spb, n % 4 === 0); n++; } };
    tick(); clickTimer = setInterval(tick, 50);
  }

  /* ---------- camera ---------- */
  async function ensureStream() {
    if (stream && stream.getVideoTracks()[0] && stream.getVideoTracks()[0].readyState === 'live' && stream._facing === S.facing) return;
    closeStream();
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: S.facing, width: { ideal: 720 }, height: { ideal: 1280 }, frameRate: { ideal: 30 } },
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 1 } }
    });
    stream._facing = S.facing;
    liveVid = document.createElement('video'); liveVid.muted = true; liveVid.playsInline = true; liveVid.srcObject = stream; hidden.appendChild(liveVid);
    await liveVid.play().catch(() => {});
  }
  function closeStream() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null; if (liveVid) { liveVid.remove(); liveVid = null; }
  }
  async function keepAwake(on) {
    try { if (on && navigator.wakeLock) wakeLock = await navigator.wakeLock.request('screen'); else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; } } catch (e) {}
  }
  function pickMime(list) { for (const m of list) { try { if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m; } catch (e) {} } return ''; }
  const TAKE_MIMES = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm', 'video/mp4'];
  const EXPORT_MIMES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

  /* ---------- recording: count-in -> shared T0 -> record + play together ---------- */
  function waitUntilCtx(target) {
    return new Promise((res) => {
      const step = () => {
        if (cancelFlag) return res(false);
        const d = target - ctx.currentTime;
        if (d <= 0) return res(true);
        if (d > 0.03) return setTimeout(step, Math.max(2, (d - 0.02) * 1000));
        while (target - ctx.currentTime > 0 && !cancelFlag) { /* spin the last few ms */ }
        res(!cancelFlag);
      };
      step();
    });
  }
  async function startRecording(retakeIdx) {
    if (mode !== 'idle') return;
    if (retakeIdx < 0 && takes.length >= MAX) return;
    cancelFlag = false;
    mode = 'countin'; tr.retake = retakeIdx;
    if (retakeIdx < 0 && !S.layoutManual) S.layout = autoLayout(takes.length + 1);
    updateUI();
    try {
      await ensureCtx();
      stopSources();
      await ensureStream();
      if (cancelFlag) { endSession(); return; }
      const others = takes.filter((_, i) => i !== retakeIdx);
      const beats = S.countIn * 4, spb = 60 / S.bpm;
      const tStart = ctx.currentTime + 0.2, T0 = tStart + beats * spb;
      tr.T0 = T0; tr.tStart = tStart; tr.beats = beats; tr.spb = spb;
      for (let i = 0; i < beats; i++) click(tStart + i * spb, i % 4 === 0);
      if (S.click) clickLoop(T0);
      const scheduled = startSources(T0, retakeIdx >= 0 ? takes[retakeIdx] : null);
      const mime = pickMime(TAKE_MIMES);
      const chunks = [];
      const mr = new MediaRecorder(stream, Object.assign({ videoBitsPerSecond: 3000000, audioBitsPerSecond: 128000 }, mime ? { mimeType: mime } : {}));
      recorder = mr;
      rec = { T0, scheduled, retake: retakeIdx, overdub: others.length > 0 || !!backing.buf, mime: mr.mimeType || mime, chunks, n: retakeIdx >= 0 ? retakeIdx + 1 : takes.length + 1, startCallCtx: null, onstartCtx: null, stopCtx: null, bpm: S.bpm, beats };
      mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      mr.onstart = () => { rec.onstartCtx = ctx.currentTime; };
      keepAwake(true);
      const ok = await waitUntilCtx(T0 - 0.002);
      if (!ok) { endSession(); return; }
      rec.startCallCtx = ctx.currentTime;
      mr.start(500);
      mode = 'recording';
      sessions.push(rec);
      updateUI();
    } catch (e) {
      console.warn('record failed', e);
      toast(e && e.name === 'NotAllowedError' ? 'Camera or mic blocked. Allow them in Chrome settings.' : 'Could not start recording: ' + (e && e.message || e));
      endSession();
    }
  }
  function endSession() {
    stopSources(); stopClicks(); keepAwake(false);
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch (e) {}
    recorder = null; mode = 'idle'; tr.retake = -1; updateUI();
  }
  async function stopRecording() {
    if (mode !== 'recording' || !recorder) return;
    const mr = recorder, r = rec; r.stopCtx = ctx.currentTime; r.lenWanted = r.stopCtx - r.T0;
    const done = new Promise((res) => { mr.onstop = res; });
    mode = 'idle'; tr.pausedAt = 0; stopSources(); stopClicks(); updateUI();
    mr.stop(); await done; recorder = null; keepAwake(false);
    const blob = new Blob(r.chunks, { type: r.mime || 'video/webm' });
    if (blob.size < 500) { toast('That take was empty. Try again.'); return; }
    const t = { id: newId(), blob, mime: blob.type, dur: 0, nudge: 0, vol: 1, mute: false, facing: S.facing, overdub: r.overdub };
    toast('Saving take...');
    await hydrate(t);
    try { await dbPut('blobs', t.id, blob); } catch (e) { toast('Storage is full: take not saved.'); }
    if (r.retake >= 0) { const old = takes[r.retake]; t.nudge = old.nudge; t.vol = old.vol; t.mute = old.mute; takes[r.retake] = t; disposeTake(old); dbDel('blobs', old.id).catch(() => {}); sel = r.retake; }
    else { takes.push(t); sel = takes.length - 1; }
    r.takeId = t.id; r.takeDur = t.dur;
    if (ctx) takeGain(t);
    if (!S.layoutManual) S.layout = autoLayout(takes.length);
    save(); updateUI(); renderPanel(); toast('Take ' + (sel + 1) + ' saved. Tap Record next to add another.');
  }
  function cancelCountIn() { cancelFlag = true; endSession(); }
  const autoLayout = (n) => (n <= 1 ? 1 : n === 2 ? 2 : n <= 4 ? 4 : 6);

  /* ---------- transport: preview ---------- */
  function play(from) {
    if (mode !== 'idle' || !takes.length && !backing.buf) return;
    ensureCtx();
    from = from == null ? tr.pausedAt : from;
    if (from >= total() - 0.05) from = 0;
    tr.T0 = ctx.currentTime + 0.12 - from; mode = 'playing'; jumpReset();
    startSources(tr.T0, null); updateUI();
  }
  function pause() { if (mode !== 'playing') return; tr.pausedAt = Math.max(0, tNow()); stopSources(); mode = 'idle'; updateUI(); }
  function restart() { const was = mode === 'playing'; if (mode === 'playing') { stopSources(); mode = 'idle'; } tr.pausedAt = 0; jumpReset(); if (was) play(0); updateUI(); }
  function replay() { if (mode === 'playing') { const t = tNow(); stopSources(); mode = 'idle'; play(Math.max(0, t)); } }

  /* ---------- drawing ---------- */
  const GRID = { 1: [1, 1], 2: [2, 1], 4: [2, 2], 6: [3, 2] };
  const jump = { cur: 0, last: -9 };
  function jumpReset() { jump.cur = sel; jump.last = -9; }
  function jumpPick(t) {
    let best = -1, bl = 0, cl = 0;
    takes.forEach((tk, i) => {
      if (!tk.env || !tk.env.length || tk.mute) return;
      const ix = Math.floor((t - eff(tk) / 1000) / 0.05); const l = ix >= 0 && ix < tk.env.length ? tk.env[ix] * tk.vol : 0;
      if (i === jump.cur) cl = l; if (l > bl) { bl = l; best = i; }
    });
    if (best >= 0 && best !== jump.cur && bl > 0.004 && t - jump.last >= 0.8 && bl > cl * 1.3 + 0.002) { jump.cur = best; jump.last = t; }
    if (jump.cur >= takes.length) jump.cur = 0;
    return jump.cur;
  }
  function items(n) {
    const live = { live: true };
    if (n === 1) { if (mode === 'recording' || mode === 'countin') return [live]; const t = takes[sel] || takes[0]; return [t ? { take: t } : null]; }
    const list = takes.map((t) => ({ take: t }));
    if (mode === 'recording' || mode === 'countin') { if (tr.retake >= 0) list[tr.retake] = live; else list.push(live); }
    const out = list.slice(0, n); while (out.length < n) out.push(null); return out;
  }
  function drawCover(g, v, x, y, w, h, mirror) {
    const vw = v.videoWidth, vh = v.videoHeight; if (!vw || !vh || v.readyState < 2) return false;
    const sc = Math.max(w / vw, h / vh), sw = w / sc, sh = h / sc, sx = (vw - sw) / 2, sy = (vh - sh) / 2;
    if (mirror) { g.save(); g.translate(x + w, y); g.scale(-1, 1); g.drawImage(v, sx, sy, sw, sh, 0, 0, w, h); g.restore(); }
    else g.drawImage(v, sx, sy, sw, sh, x, y, w, h);
    return true;
  }
  function drawScene(g, size, preview, t) {
    g.fillStyle = '#0b0e12'; g.fillRect(0, 0, size, size);
    if (!preview && S.exMode === 'jump' && takes.length) {
      const k = jumpPick(t); const tk = takes[k]; if (tk) drawCover(g, tk.vid, 0, 0, size, size, false); return;
    }
    const n = S.layout, [cols, rows] = GRID[n] || GRID[1];
    const cw = size / cols, ch = size / rows, list = items(n);
    list.forEach((it, i) => {
      const x = (i % cols) * cw, y = Math.floor(i / cols) * ch, pad = n > 1 ? 1.5 : 0;
      g.fillStyle = '#12161c'; g.fillRect(x + pad, y + pad, cw - 2 * pad, ch - 2 * pad);
      if (!it) return;
      g.save(); g.beginPath(); g.rect(x + pad, y + pad, cw - 2 * pad, ch - 2 * pad); g.clip();
      if (it.live) { if (liveVid) drawCover(g, liveVid, x, y, cw, ch, preview && S.facing === 'user'); }
      else drawCover(g, it.take.vid, x, y, cw, ch, false);
      g.restore();
      if (preview) {
        if (it.live && mode === 'recording') { g.strokeStyle = '#ff4d4d'; g.lineWidth = 5; g.strokeRect(x + 3, y + 3, cw - 6, ch - 6); }
        else if (it.take && takes.indexOf(it.take) === sel && takes.length > 0) { g.strokeStyle = '#4da3ff'; g.lineWidth = 5; g.strokeRect(x + 3, y + 3, cw - 6, ch - 6); }
        if (it.take && it.take.mute) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x + pad, y + pad, cw - 2 * pad, ch - 2 * pad); }
      }
    });
  }
  function syncVideos(t, playing) {
    takes.forEach((tk, i) => {
      const v = tk.vid; if (!v || tk === takes[tr.retake] && (mode === 'recording' || mode === 'countin')) return;
      const target = t - eff(tk) / 1000, dur = tk.dur || 0;
      if (playing && target >= 0 && target < dur) {
        if (v.paused) { if (!v.seeking) { v.currentTime = Math.max(0, target + 0.04); v.play().catch(() => {}); } }
        else if (!v.seeking && Math.abs(v.currentTime - target) > 0.15) v.currentTime = target + 0.04;
      } else {
        if (!v.paused) v.pause();
        const want = clamp(target, 0, Math.max(0, dur - 0.05));
        if (!v.seeking && Math.abs(v.currentTime - want) > 0.04) v.currentTime = want;
      }
    });
  }

  /* ---------- main loop ---------- */
  const cv = $('#cv'), g0 = cv.getContext('2d');
  let exp = null;
  function loop() {
    requestAnimationFrame(loop);
    const playing = mode === 'playing' || mode === 'recording' || mode === 'exporting' || mode === 'countin';
    const t = ctx ? tNow() : tr.pausedAt;
    if (mode === 'idle' || playing) syncVideos(t, mode !== 'idle' && !(mode === 'countin'));
    drawScene(g0, cv.width, true, t);
    if (mode === 'countin' && ctx) {
      const idx = Math.floor((ctx.currentTime - tr.tStart) / tr.spb);
      const el = $('#count'); el.hidden = !(tr.beats && idx >= 0 && idx < tr.beats); if (!el.hidden) el.textContent = String((idx % 4) + 1);
    } else $('#count').hidden = true;
    $('#recBadge').hidden = mode !== 'recording';
    if (mode === 'recording') $('#recTime').textContent = fmt(t);
    if (mode === 'playing' && t > total() + 0.15) { pause(); tr.pausedAt = 0; updateUI(); }
    if (mode === 'exporting' && exp) exportFrame(t);
    const tot = total(); const sk = $('#seek');
    if (!sk._drag) sk.value = tot ? Math.round(clamp(t / tot, 0, 1) * 1000) : 0;
    $('#tCur').textContent = fmt(Math.max(0, t)); $('#tTot').textContent = fmt(tot);
  }

  /* ---------- UI ---------- */
  function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 3200); }
  function updateUI() {
    const big = $('#bigBtn'), n = takes.length;
    big.classList.remove('rec', 'red', 'green', 'grey', 'gold'); big.disabled = false;
    if (mode === 'recording') { big.textContent = 'Stop take ' + (tr.retake >= 0 ? tr.retake + 1 : n + 1); big.classList.add('red', 'rec'); }
    else if (mode === 'countin') { big.textContent = 'Cancel'; big.classList.add('grey'); }
    else if (mode === 'exporting') { big.textContent = 'Exporting...'; big.classList.add('grey'); big.disabled = true; }
    else if (n >= MAX) { big.textContent = mode === 'playing' ? 'Pause' : 'Play all (6 of 6 takes)'; big.classList.add('green'); }
    else if (n === 0) { big.textContent = 'Record take 1'; big.classList.add('red'); }
    else { big.textContent = 'Record next: take ' + (n + 1); big.classList.add('red'); }
    const busy = mode === 'recording' || mode === 'countin' || mode === 'exporting';
    $('#btnPlay').textContent = mode === 'playing' ? 'Pause' : 'Play all';
    $('#btnPlay').disabled = busy || (!n && !backing.buf);
    $('#btnRestart').disabled = busy || (!n && !backing.buf);
    $('#btnExport').disabled = busy || !n;
    $('#btnSetup').disabled = mode === 'recording' || mode === 'exporting';
    $('#hint').hidden = n > 0 || mode === 'recording' || mode === 'countin';
    $$('#layoutRow .chip').forEach((b) => b.classList.toggle('active', +b.dataset.layout === S.layout));
    const row = $('#takeRow'); row.innerHTML = '';
    for (let i = 0; i < MAX; i++) {
      const t = takes[i], b = document.createElement('button');
      b.className = 'chip' + (t ? '' : ' empty') + (t && i === sel ? ' sel' : '') + (t && t.mute ? ' muted' : '') + ((mode === 'recording' || mode === 'countin') && (tr.retake === i || (tr.retake < 0 && i === n)) ? ' live' : '');
      b.innerHTML = '<small>Take</small><b>' + (i + 1) + '</b>'; b.dataset.take = i; b.disabled = !t || busy;
      row.appendChild(b);
    }
    $('#pRetake').disabled = busy || !takes[sel]; $('#pDelete').disabled = busy || !takes[sel]; $('#pClap').disabled = busy || takes.length < 2;
  }
  function renderPanel() {
    const t = takes[sel], body = $('#pBody');
    body.style.opacity = t ? 1 : 0.35; body.style.pointerEvents = t ? '' : 'none';
    if (!t) { $('#pTitle').textContent = 'No takes yet'; $('#pInfo').textContent = 'Record to see controls here'; return; }
    $('#pTitle').textContent = 'Take ' + (sel + 1);
    $('#pInfo').textContent = (t.facing === 'user' ? 'Front cam' : 'Back cam') + ' | ' + fmt(t.dur) + (t.onset != null ? ' | clap ' + Math.round(t.onset * 1000) + ' ms' : '');
    $('#pVol').value = Math.round(t.vol * 100); $('#pVolV').textContent = Math.round(t.vol * 100) + '%';
    $('#pNudge').value = t.nudge; $('#pNudgeV').textContent = (t.nudge > 0 ? '+' : '') + t.nudge + ' ms';
    $('#pMute').textContent = t.mute ? 'Unmute' : 'Mute'; $('#pMute').classList.toggle('on', t.mute);
    $('#pDelete').textContent = 'Delete'; $('#pDelete')._arm = false;
  }
  function setNudge(v) { const t = takes[sel]; if (!t) return; t.nudge = clamp(Math.round(v), -500, 500); $('#pNudge').value = t.nudge; $('#pNudgeV').textContent = (t.nudge > 0 ? '+' : '') + t.nudge + ' ms'; save(); clearTimeout(setNudge.t); setNudge.t = setTimeout(replay, 120); }
  function renderSetup() {
    const seg = (id, val) => $$('#' + id + ' .chip').forEach((b) => b.classList.toggle('active', String(b.dataset.v) === String(val)));
    seg('segCount', S.countIn); seg('segClick', S.click); seg('segCam', S.facing); seg('segLoop', S.bloop);
    $('#bpm').value = S.bpm; $('#bpmV').textContent = S.bpm + ' BPM';
    const l = latMs(); $('#lat').value = l; $('#latV').textContent = l + ' ms' + (S.latency == null ? ' (auto)' : '');
    $('#bName').textContent = backing.blob ? backing.name.slice(0, 22) : 'none';
    $('#bVol').value = S.bvol; $('#bMute').textContent = S.bmute ? 'Unmute' : 'Mute'; $('#bMute').classList.toggle('on', S.bmute);
    $('#bClear').disabled = !backing.blob;
  }

  function wire() {
    $('#bigBtn').onclick = () => {
      if (mode === 'recording') return stopRecording();
      if (mode === 'countin') return cancelCountIn();
      if (mode === 'playing') pause();
      if (mode !== 'idle') return;
      if (takes.length >= MAX) return play();
      startRecording(-1);
    };
    $('#btnPlay').onclick = () => (mode === 'playing' ? pause() : play());
    $('#btnRestart').onclick = restart;
    $('#btnSetup').onclick = () => { renderSetup(); $('#setup').hidden = false; };
    $$('[data-close]').forEach((b) => (b.onclick = () => { $('#' + b.dataset.close).hidden = true; if (b.dataset.close === 'exsheet') exitExportUI(); save(); }));
    $$('#layoutRow .chip').forEach((b) => (b.onclick = () => { S.layout = +b.dataset.layout; S.layoutManual = true; updateUI(); save(); }));
    $('#takeRow').onclick = (e) => { const b = e.target.closest('[data-take]'); if (!b || b.disabled) return; sel = +b.dataset.take; renderPanel(); updateUI(); save(); };
    const sk = $('#seek'); let was = false;
    sk.addEventListener('pointerdown', () => { sk._drag = true; was = mode === 'playing'; if (was) pause(); });
    sk.addEventListener('input', () => { tr.pausedAt = (sk.value / 1000) * total(); });
    const up = () => { if (!sk._drag) return; sk._drag = false; tr.pausedAt = (sk.value / 1000) * total(); if (was) play(tr.pausedAt); };
    sk.addEventListener('change', up); sk.addEventListener('pointerup', up);
    $('#pVol').oninput = (e) => { const t = takes[sel]; if (!t) return; t.vol = e.target.value / 100; $('#pVolV').textContent = e.target.value + '%'; if (ctx) applyGain(t); save(); };
    $('#pMute').onclick = () => { const t = takes[sel]; if (!t) return; t.mute = !t.mute; if (ctx) applyGain(t); renderPanel(); updateUI(); save(); };
    $('#pNudge').oninput = (e) => setNudge(+e.target.value);
    $$('[data-nudge]').forEach((b) => (b.onclick = () => { const d = +b.dataset.nudge, t = takes[sel]; if (t) setNudge(d === 0 ? 0 : t.nudge + d); }));
    $('#pRetake').onclick = () => { if (takes[sel]) startRecording(sel); };
    $('#pDelete').onclick = () => {
      const b = $('#pDelete'); if (!takes[sel]) return;
      if (!b._arm) { b._arm = true; b.textContent = 'Tap again to delete'; setTimeout(() => { b._arm = false; b.textContent = 'Delete'; }, 2500); return; }
      const [t] = takes.splice(sel, 1); disposeTake(t); dbDel('blobs', t.id).catch(() => {});
      sel = clamp(sel, 0, takes.length - 1); if (!S.layoutManual) S.layout = autoLayout(takes.length);
      tr.pausedAt = 0; if (mode === 'playing') replay(); renderPanel(); updateUI(); save(); toast('Take deleted');
    };
    $('#pClap').onclick = clapSync;
    // setup sheet
    const segs = { segCount: (v) => (S.countIn = +v), segClick: (v) => (S.click = +v), segCam: (v) => { S.facing = v; closeStream(); }, segLoop: (v) => (S.bloop = +v) };
    Object.keys(segs).forEach((id) => $$('#' + id + ' .chip').forEach((b) => (b.onclick = () => { segs[id](b.dataset.v); renderSetup(); save(); })));
    const setBpm = (v) => { S.bpm = clamp(Math.round(v), 40, 220); renderSetup(); save(); };
    $('#bpm').oninput = (e) => setBpm(+e.target.value); $('#bpmM').onclick = () => setBpm(S.bpm - 1); $('#bpmP').onclick = () => setBpm(S.bpm + 1);
    $('#lat').oninput = (e) => { S.latency = +e.target.value; renderSetup(); save(); replay(); };
    $('#latAuto').onclick = () => { S.latency = null; S.autoLat = null; ensureCtx(); S.autoLat = autoLat(); renderSetup(); save(); };
    $('#bImport').onclick = () => $('#bFile').click();
    $('#bFile').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const buf = await decode(f); backing.blob = f; backing.name = f.name; backing.buf = buf; await dbPut('blobs', 'backing', f); save(); renderSetup(); updateUI(); toast('Backing track added'); }
      catch (err) { toast('Could not read that audio file'); }
      e.target.value = '';
    };
    $('#bClear').onclick = () => { backing.blob = null; backing.buf = null; backing.name = ''; dbDel('blobs', 'backing').catch(() => {}); save(); renderSetup(); updateUI(); replay(); };
    $('#bVol').oninput = (e) => { S.bvol = +e.target.value; if (ctx) applyBackingGain(); save(); };
    $('#bMute').onclick = () => { S.bmute = !S.bmute; if (ctx) applyBackingGain(); renderSetup(); save(); };
    // export sheet
    $('#btnExport').onclick = () => { if (!takes.length) return; pause(); exitExportUI(); $('#exsheet').hidden = false; };
    $$('#segExMode .chip').forEach((b) => (b.onclick = () => { S.exMode = b.dataset.v; syncExUI(); save(); }));
    $('#exStart').onclick = startExport; $('#exCancel').onclick = cancelExport;
    $('#exSave').onclick = saveExport; $('#exShare').onclick = shareExport;
    document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'idle') closeStream(); });
  }
  function syncExUI() {
    $$('#segExMode .chip').forEach((b) => b.classList.toggle('active', b.dataset.v === S.exMode));
    $('#exNote').textContent = S.exMode === 'jump' ? 'Jump-cut: shows whichever take is loudest, holding each shot at least 0.8 s.' : 'Grid: all takes at once, using the layout you picked (' + S.layout + ' box' + (S.layout > 1 ? 'es' : '') + ').';
  }
  function exitExportUI() { if (mode === 'exporting') return; $('#exSetup').hidden = false; $('#exBusy').hidden = true; $('#exDone').hidden = true; syncExUI(); }

  /* ---------- clap sync ---------- */
  function clapSync() {
    const ref = takes[0]; if (!ref || ref.onset == null) return toast('No clear clap or loud hit found in take 1');
    let n = 0, skipped = 0;
    takes.slice(1).forEach((t) => {
      if (t.onset == null) { skipped++; return; }
      t.nudge = clamp(Math.round(latOf(t) + eff(ref) + ref.onset * 1000 - t.onset * 1000), -500, 500); n++;
    });
    renderPanel(); save(); replay();
    toast(n ? 'Lined up ' + n + ' take' + (n > 1 ? 's' : '') + ' to take 1 by the first loud hit' + (skipped ? ' (' + skipped + ' had none)' : '') : 'No loud hit found in the other takes');
  }

  /* ---------- export ---------- */
  async function startExport() {
    if (mode !== 'idle' || !takes.length) return;
    const mime = pickMime(EXPORT_MIMES);
    if (!mime) return toast('This browser cannot record video files.');
    await ensureCtx(); stopSources();
    const cvx = document.createElement('canvas'); cvx.width = cvx.height = EXPORT_PX; const gx = cvx.getContext('2d');
    exportDest = ctx.createMediaStreamDestination(); master.connect(exportDest);
    const vs = cvx.captureStream(30);
    const ms = new MediaStream([...vs.getVideoTracks(), ...exportDest.stream.getAudioTracks()]);
    const chunks = [];
    const mr = new MediaRecorder(ms, { mimeType: mime, videoBitsPerSecond: 5000000, audioBitsPerSecond: 160000 });
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const tot = total() + 0.3;
    exp = { cvx, gx, mr, chunks, mime, tot, cancelled: false, startedAt: performance.now() };
    $('#exSetup').hidden = true; $('#exBusy').hidden = false; $('#exDone').hidden = true; $('#exBar').style.width = '0%';
    keepAwake(true);
    mode = 'exporting'; tr.T0 = ctx.currentTime + 0.15; jumpReset(); jump.cur = 0;
    mr.start(500);
    startSources(tr.T0, null);
    exp.done = new Promise((res) => { mr.onstop = res; });
    updateUI();
    exp.done.then(finishExport);
  }
  function exportFrame(t) {
    drawScene(exp.gx, EXPORT_PX, false, Math.max(0, t));
    const p = clamp(t / exp.tot, 0, 1); $('#exBar').style.width = Math.round(p * 100) + '%';
    $('#exStat').textContent = 'Exporting ' + Math.round(p * 100) + '% (' + fmt(Math.max(0, t)) + ' of ' + fmt(exp.tot) + ')';
    if (t >= exp.tot && exp.mr.state === 'recording') exp.mr.stop();
  }
  function cancelExport() { if (exp) { exp.cancelled = true; if (exp.mr.state === 'recording') exp.mr.stop(); } }
  function finishExport() {
    const e = exp; exp = null;
    stopSources(); try { master.disconnect(exportDest); } catch (x) {} exportDest = null; keepAwake(false);
    mode = 'idle'; tr.pausedAt = 0; updateUI();
    if (e.cancelled) { exitExportUI(); toast('Export cancelled'); return; }
    const blob = new Blob(e.chunks, { type: e.mime.split(';')[0] });
    const ext = blob.type.indexOf('mp4') >= 0 ? 'mp4' : 'webm';
    const d = new Date(), p = (n) => String(n).padStart(2, '0');
    lastExport = { blob, ext, name: 'multitake-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.' + ext, mime: e.mime, secs: e.tot, url: URL.createObjectURL(blob) };
    $('#exBusy').hidden = true; $('#exDone').hidden = false;
    $('#exVid').src = lastExport.url;
    $('#exInfo').textContent = lastExport.name + ' | ' + (blob.size / 1048576).toFixed(1) + ' MB | ' + ext.toUpperCase() + (ext === 'webm' ? ' (this browser has no MP4 recorder)' : '');
    $('#exShare').hidden = !(navigator.share && navigator.canShare && navigator.canShare({ files: [new File([blob], lastExport.name, { type: blob.type })] }));
  }
  function saveExport() { if (!lastExport) return; const a = document.createElement('a'); a.href = lastExport.url; a.download = lastExport.name; document.body.appendChild(a); a.click(); a.remove(); toast('Saving to Downloads'); }
  async function shareExport() { if (!lastExport) return; try { await navigator.share({ files: [new File([lastExport.blob], lastExport.name, { type: lastExport.blob.type })], title: 'Multi-Take Video' }); } catch (e) { if (e.name !== 'AbortError') toast('Share did not work. Use Save video.'); } }

  /* ---------- boot ---------- */
  async function boot() {
    wire();
    try {
      const st = await dbGet('meta', 'state');
      if (st) {
        Object.assign(S, st.S || {}); sel = st.sel || 0;
        for (const m of st.takes || []) { const b = await dbGet('blobs', m.id); if (!b) continue; const t = Object.assign({}, m, { blob: b }); await hydrate(t); if (!m.dur) t.dur = t.dur || 0; takes.push(t); }
        if (st.backing) { const b = await dbGet('blobs', 'backing'); if (b) { backing.blob = b; backing.name = st.backing.name; try { backing.buf = await decode(b); } catch (e) {} } }
        sel = clamp(sel, 0, Math.max(0, takes.length - 1));
      }
    } catch (e) { console.warn('restore failed', e); }
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    renderPanel(); updateUI(); renderSetup(); syncExUI();
    requestAnimationFrame(loop);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
    window.__mt.ready = true;
  }
  window.__mt = { S, takes, backing, sessions, get mode() { return mode; }, get lastExport() { return lastExport; }, get ctx() { return ctx; }, tr, eff, latMs, total };
  boot();
})();
