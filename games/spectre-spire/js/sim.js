// The authoritative game: creatures, capture-jar physics, containment pads, hearts, death heads, abilities, bots and the shop.
// Income: a bagged creature drops into a jar; jars dropped on the active containment pad fill its share of the quota.
// Pacing: creatures start asleep and hidden; they wake when you get close or when the level's idle timer runs out,
// and the longer you stay the more dangerous it gets. After the last pad, everything wakes: run back to the van.
// Runs on the host's browser (or alone in solo). Guests only send their pose and button presses.
import { HUNTERS, GHOSTS, LOOT, SHOP, T, shopPrice, idleTimeFor, quietFor } from './config.js?v=11';
import { buildFloor, collideCircle, lineClear, inElevator, flowField, flowDir, openFront } from './tower.js?v=11';
import { makeRng, hashSeed } from './rng.js?v=11';

export const GHOST_KINDS = Object.keys(GHOSTS);
export const LOOT_KINDS = Object.keys(LOOT);
const r2 = (v) => Math.round(v * 100) / 100;

export function aimVector(yaw, pitch) {
  const cp = Math.cos(pitch);
  return { x: -Math.sin(yaw) * cp, y: Math.sin(pitch), z: -Math.cos(yaw) * cp };
}

export class Sim {
  constructor({ runSeed, tower, roster, restore }) {
    this.runSeed = runSeed;
    this.tower = tower;
    this.rng = makeRng(hashSeed(runSeed, 'sim'));
    this.hunters = new Map();
    roster.forEach((p, i) => this.hunters.set(p.pid, this.newHunter(p, i)));
    this.up = Object.fromEntries(SHOP.map((s) => [s.id, 0]));
    this.gold = 0;
    this.n = 0;
    this.prevType = null;
    this.events = [];
    this.eid = 0;
    this.phase = 'play';
    this.result = null;
    this.flowCache = new Map();
    if (restore) this.adoptSnapshot(restore);
    else this.startFloor(1);
  }

  newHunter(p, i) {
    return { pid: p.pid, name: p.name, h: p.h, ctrl: p.ctrl, slot: i, x: 0, y: 0, z: 0, yaw: 0, pitch: 0,
      suck: false, want: -1, hold: -1, hp: T.maxHearts, down: false, revive: 0, cd: 0, turbo: 0, dash: 0, inv: 0,
      abSeq: 0, lastAb: 0, buySeq: 0, lastBuy: 0, useSeq: 0, ready: 0, bot: p.ctrl === 'bot' ? { think: 0, goal: null } : null,
      stats: { caught: 0, hauled: 0, broken: 0, escaped: 0 }, head: -1 };
  }

  emit(e) { e.id = ++this.eid; this.events.push(e); if (this.events.length > 40) this.events.shift(); }

  get standing() { let n = 0; for (const h of this.hunters.values()) if (!h.down) n++; return n; }
  get mul() {
    return { tank: 1 + 0.25 * this.up.tank, beam: this.up.beam * 2 + (this.up.lamp || 0), speed: 1 + 0.1 * this.up.shoes, pad: Math.pow(0.7, this.up.pad), cool: Math.pow(0.8, this.up.cool) };
  }

  startFloor(n) {
    this.n = n;
    this.floor = buildFloor({ runSeed: this.runSeed, n, players: this.hunters.size, tower: this.tower });
    const f = this.floor;
    this.type = f.theme;
    this.levelT = 0;
    // idle timer before everything wakes on its own; now and then a level wakes much sooner (like the real thing)
    const r = makeRng(hashSeed(this.runSeed, 'wake', n));
    // a quiet stretch with no creatures at all, then they turn up one by one (hiding); later the sleepers wake on their own
    this.quiet = quietFor(n) * r.range(0.9, 1.1);
    this.wakeAt = this.quiet + idleTimeFor(n) * (r.chance(0.15) ? 0.4 : 1) * r.range(0.9, 1.15);
    this.bag = 0; // captured creatures not yet cashed in at a pad
    // the level's creatures arrive later: harmless shy ones first, then the threats, the Night Manager last
    const rank = (g) => (g.kind === 'boss' ? 2 : GHOSTS[g.kind].shy ? 0 : 1);
    this.queue = f.ghosts.map((g, i) => ({ ...g, i })).sort((a, b) => rank(a) - rank(b) || a.i - b.i);
    this.qi = 0;
    this.spawnT = 2; // counts down only once the quiet stretch is over
    this.depart = 0;
    this.respawnT = this.respawnGap();
    this.revealT = 0;
    this.leaving = false; this.wokeAll = false;
    this.flowCache.clear();
    this.elevFlow = flowField(f, f.elevator.x, f.elevator.z);
    this.ghosts = [];
    this.nextGhostId = f.ghosts.length;
    this.loot = [];
    this.nextLootId = 0;
    this.pads = f.pads.map((p) => ({ ...p, state: 'idle', got: 0, t: 0 }));
    this.cages = [];
    this.wards = [];
    this.opens = new Map((f.opens || []).map((o) => [o.id, { id: o.id, open: 0, popped: 0, looted: 0 }]));
    let i = 0;
    for (const h of this.hunters.values()) {
      const s = f.spawns[i++ % f.spawns.length];
      Object.assign(h, { x: s.x, y: 0, z: s.z, yaw: s.yaw, pitch: 0, hold: -1, want: -1, suck: false, turbo: 0, dash: 0, inv: 2, head: -1 });
      if (h.down) { h.down = false; h.hp = 1; } // fallen hunters come back on the next level with one heart
      if (h.bot) h.bot.goal = null;
    }
    this.phase = 'play';
    this.emit({ k: 'floor', n, type: this.type });
  }

  // seconds between new creatures turning up; shrinks the longer the team stays and level by level
  respawnGap() { return Math.max(14, 80 - this.n * 6 - (this.levelT || 0) * 0.2); }
  get activePad() { return this.pads ? this.pads.find((p) => p.state === 'active' || p.state === 'extracting') : null; }
  // how dangerous the level is right now: 0 calm .. 1 frantic
  get danger() {
    const t = Math.max(0, this.levelT - this.quiet);
    if (!t && !this.leaving) return 0;
    return Math.min(1, (this.levelT > this.wakeAt ? 0.25 : 0) + t / 400 + this.n * 0.05 + (this.leaving ? 0.35 : 0));
  }

  newGhost(kind, x, z, id) {
    const def = GHOSTS[kind];
    return { id, kind, def, x, y: def.ground ? def.size * 0.5 : 1.5, z, vx: 0, vz: 0, face: 0, mode: 'idle', t: this.rng.range(0, 2), wx: x, wz: z,
      stunAcc: 0, stunT: 0, immune: 0, cap: 0, hp: kind === 'boss' ? def.hp : 1, target: null, suckers: 0, power: 0, sx: 0, sy: 0, sz: 0, gone: false, summon: 6 };
  }

  // value sitting on the active pad (what its monitor shows)
  get collected() { const p = this.activePad; return p ? p.got : 0; }
  get padsDone() { return this.pads.filter((p) => p.state === 'done').length; }

  // ---------- inputs
  setInput(pid, inp) {
    const h = this.hunters.get(pid);
    if (!h || h.ctrl === 'bot') return;
    if (inp.x !== undefined && !h.down) { h.x = inp.x; h.y = inp.y; h.z = inp.z; }
    if (inp.yw !== undefined) { h.yaw = inp.yw; h.pitch = inp.pt; }
    h.suck = !!inp.s;
    if (inp.ab > h.abSeq) h.abSeq = inp.ab;
    if (inp.bs > h.buySeq) { h.buySeq = inp.bs; h.buyItem = inp.bi; }
    if (inp.rd !== undefined) h.ready = inp.rd;
    if (inp.us > (h.useSeq || 0)) { h.useSeq = inp.us; this.tryOpen(h, inp.ui); }
  }
  addHunter(p) { if (!this.hunters.has(p.pid)) { const h = this.newHunter(p, this.hunters.size); const s = this.floor.spawns[h.slot % 6]; h.x = s.x; h.z = s.z; this.hunters.set(p.pid, h); } }
  removeHunter(pid) {
    const h = this.hunters.get(pid); if (!h) return;
    for (const l of this.loot) l.holders = l.holders.filter((x) => x !== pid);
    this.hunters.delete(pid);
    this.emit({ k: 'left', name: h.name });
  }


  tryOpen(h, id) {
    if (!h || h.down || id == null || id < 0) return;
    const def = (this.floor.opens || []).find((o) => o.id === id);
    const st = this.opens.get(id);
    if (!def || !st) return;
    const fr = openFront(def, 0.55);
    if (Math.hypot(h.x - fr.x, h.z - fr.z) > T.useRange + 0.6) return;
    if (st.open) {
      // already open: close only if nothing is waiting to jump out
      if (!st.popped && def.hide === 'ghost' && this.levelT < this.quiet) return;
      if (!st.popped && def.hide === 'ghost') { this.popOpen(h, def, st); return; }
      st.open = 0;
      this.emit({ k: 'shut', id, x: def.x, z: def.z });
      return;
    }
    st.open = 1;
    this.popOpen(h, def, st);
  }

  popOpen(h, def, st) {
    const fr = openFront(def, def.hide === 'ghost' ? 0.9 : 0.55);
    if (def.hide === 'ghost' && !st.popped) {
      if (this.levelT < this.quiet) {
        this.emit({ k: 'open', id: def.id, hide: 'wait', x: def.x, y: fr.y, z: def.z });
        return;
      }
      st.popped = 1;
      const kind = def.ghostKind || 'puff';
      const g = this.newGhost(kind, fr.x, fr.z, this.nextGhostId++);
      g.y = def.kind === 'chest' || def.kind === 'dresser' || def.kind === 'crates' || def.kind === 'counter' ? Math.max(0.4, def.h * 0.4) : 1.05;
      if (h) g.face = Math.atan2(-(h.x - g.x), -(h.z - g.z));
      g.mode = 'idle';
      g.stunT = T.stunTime * 0.9;
      g.stunAcc = 0;
      g.immune = 0;
      this.ghosts.push(g);
      this.emit({ k: 'pop', id: def.id, gid: g.id, kind, x: g.x, y: g.y, z: g.z });
      return;
    }
    if (def.hide === 'bonus' && !st.looted) {
      st.looted = 1;
      this.gold += def.bonus || 15;
      this.emit({ k: 'find', id: def.id, v: def.bonus || 15, x: def.x, y: fr.y, z: def.z });
      return;
    }
    this.emit({ k: 'open', id: def.id, hide: 'empty', x: def.x, y: fr.y, z: def.z });
  }

  stepOpenPops() {
    if (this.levelT < this.quiet) return;
    for (const def of this.floor.opens || []) {
      const st = this.opens.get(def.id);
      if (!st || !st.open || st.popped || def.hide !== 'ghost') continue;
      this.popOpen(null, def, st);
    }
  }

  // ---------- main step
  step(dt) {
    if (this.phase === 'win' || this.phase === 'lose') return;
    if (this.phase === 'lift') { this.liftT -= dt; if (this.liftT <= 0) this.afterLift(); return; }
    if (this.phase === 'shop') { this.stepShop(dt); return; }
    const f = this.floor;
    this.levelT += dt;
    this.revealT = Math.max(0, this.revealT - dt);
    for (const w of this.wards) w.t -= dt;
    this.wards = this.wards.filter((w) => w.t > 0);
    for (const h of this.hunters.values()) this.stepHunter(h, dt);
    this.stepRevive(dt);
    this.stepLight(dt);
    for (const g of this.ghosts) if (!g.gone) this.stepGhost(g, dt);
    this.ghosts = this.ghosts.filter((g) => !g.gone);
    this.stepLoot(dt);
    this.stepPads(dt);
    this.stepRespawn(dt);
    this.stepOpenPops();
    if (this.standing === 0) return this.lose('down');
    // all pads filled: everyone still standing gets back in the van; heads carried into the van come back to life
    if (this.leaving) {
      let all = true;
      for (const h of this.hunters.values()) if (!h.down && !inElevator(f, h.x, h.z)) all = false;
      if (all) { if (this.depart <= 0) this.emit({ k: 'depart' }); this.depart += dt; if (this.depart >= 2.5) return this.leaveFloor(); }
      else this.depart = 0;
    }
  }

  // stand next to a fallen teammate's head for a moment to bring them back (no carrying)
  stepRevive(dt) {
    for (const h of this.hunters.values()) {
      if (!h.down) continue;
      const l = this.loot.find((x) => x.id === h.head && !x.gone);
      if (!l) continue;
      let near = false;
      for (const o of this.hunters.values()) if (!o.down && Math.hypot(o.x - l.x, o.z - l.z) < T.reviveRange) near = true;
      h.revive = near ? h.revive + dt : Math.max(0, h.revive - dt * 0.5);
      if (h.revive >= T.reviveTime) this.reviveHead(l, l.x, l.z);
    }
  }

  // containment pads: walk onto one to switch it on (one at a time); standing on it cashes in what the team has caught
  stepPads(dt) {
    const f = this.floor, half = T.padSize / 2;
    const act = this.activePad;
    if (!act && !this.leaving) {
      for (const p of this.pads) {
        if (p.state !== 'idle') continue;
        for (const h of this.hunters.values()) if (!h.down && Math.abs(h.x - p.x) < half && Math.abs(h.z - p.z) < half) { p.state = 'active'; this.emit({ k: 'padon', pid: p.id, x: p.x, z: p.z }); break; }
        if (p.state === 'active') break;
      }
    }
    for (const p of this.pads) {
      if (p.state === 'active') {
        let on = false;
        for (const h of this.hunters.values()) if (!h.down && Math.abs(h.x - p.x) < half && Math.abs(h.z - p.z) < half) on = true;
        if (on && this.bag > 0) {
          const mv = Math.min(this.bag, Math.max(80, p.need * 0.8) * dt, p.need - p.got);
          if (p.got === 0 || !p.feeding) this.emit({ k: 'in', pid: p.id, x: p.x, z: p.z });
          p.got += mv; this.bag -= mv; p.feeding = true;
          if (this.bag < 0.5) { p.got += this.bag; this.bag = 0; }
          if (p.need - p.got < 0.5) p.got = p.need;
        } else p.feeding = false;
        if (p.got >= p.need - 0.01) { p.got = Math.round(p.got); this.bag = Math.round(this.bag); p.state = 'extracting'; p.t = T.extractTime; this.emit({ k: 'extract', pid: p.id, x: p.x, z: p.z, v: p.got }); }
      } else if (p.state === 'extracting') {
        p.t -= dt;
        if (p.t <= 0) {
          // the vent takes the cash-in into team money, and every fallen teammate is rebuilt beside the pad
          const v = Math.round(p.got);
          this.gold += v; p.got = v; p.state = 'done';
          let k = 0;
          for (const l of this.loot) if (!l.gone && l.kind === 'head') { this.reviveHead(l, p.x + (k % 2 ? 1 : -1) * 0.9, p.z + half + 0.8); k++; }
          this.emit({ k: 'padDone', pid: p.id, v, x: p.x, z: p.z, left: this.pads.filter((q) => q.state !== 'done').length });
          if (this.pads.every((q) => q.state === 'done')) {
            this.leaving = true;
            this.emit({ k: 'leave' });
            for (const g of this.ghosts) if (g.mode === 'sleep') { g.mode = 'idle'; g.t = 0; }
            this.respawnT = 4;
          }
        }
      }
    }
    void f;
  }

  reviveHead(l, x, z) {
    const h = this.hunters.get(l.owner);
    l.gone = true;
    for (const pid of l.holders) { const o = this.hunters.get(pid); if (o) o.hold = -1; }
    if (!h || !h.down) return;
    h.down = false; h.hp = 1; h.inv = 2; h.head = -1; h.x = x; h.z = z; h.y = 0;
    [h.x, h.z] = collideCircle(this.floor, h.x, h.z, T.playerR);
    this.emit({ k: 'rev', pid: h.pid });
  }

  stepHunter(h, dt) {
    h.cd = Math.max(0, h.cd - dt); h.turbo = Math.max(0, h.turbo - dt); h.dash = Math.max(0, h.dash - dt); h.inv = Math.max(0, h.inv - dt);
    if (h.bot) this.stepBot(h, dt);
    // abilities
    if (h.abSeq > h.lastAb) { h.lastAb = h.abSeq; if (!h.down && h.cd <= 0) this.useAbility(h); }
    h.want = -1; h.hold = -1; // nothing to pick up any more
    // a fallen hunter is just a head now: their view rides on it until a teammate stands by it, or a pad extracts
    if (h.down) {
      const l = this.loot.find((x) => x.id === h.head && !x.gone);
      if (l) { h.x = l.x; h.y = Math.max(0, l.y - T.eye + 0.1); h.z = l.z; }
    }
  }

  useAbility(h) {
    const def = HUNTERS[h.h];
    h.cd = def.cd * this.mul.cool;
    const a = def.ability;
    this.emit({ k: 'ab', pid: h.pid, a, x: r2(h.x), z: r2(h.z) });
    if (a === 'strobe') {
      for (const g of this.ghosts) if (Math.hypot(g.x - h.x, g.z - h.z) < 10 && g.immune <= 0) this.stunGhost(g, h.pid);
    } else if (a === 'turbo') h.turbo = 6;
    else if (a === 'ward') this.wards.push({ x: h.x, z: h.z, t: 8, r: 2.8 });
    else if (a === 'mend') {
      for (const l of this.loot) if (!l.gone && l.kind === 'head' && Math.hypot(l.x - h.x, l.z - h.z) < 4) this.reviveHead(l, l.x, l.z); // Mend brings a head nearby straight back
      for (const o of this.hunters.values()) if (Math.hypot(o.x - h.x, o.z - h.z) < 6) {
        if (!o.down) { o.hp = T.maxHearts; o.inv = 1.5; }
      }
    } else if (a === 'lantern') this.revealT = 8;
    else if (a === 'dash') h.dash = 5;
  }

  stunGhost(g, by) {
    if (g.stunT > 0) return;
    g.stunT = g.kind === 'boss' ? T.stunTime * 0.8 : T.stunTime; g.stunAcc = 0; g.mode = 'idle';
    this.emit({ k: 'stun', gid: g.id, by });
  }

  // flashlights stun, vacuums pull
  stepLight(dt) {
    const m = this.mul, standing = this.standing;
    for (const g of this.ghosts) { g.suckers = 0; g.power = 0; g.sx = 0; g.sy = 0; g.sz = 0; g.lit = false; }
    for (const h of this.hunters.values()) {
      if (h.down) continue;
      const ex = h.x, ey = h.y + T.eye, ez = h.z, a = aimVector(h.yaw, h.pitch);
      for (const g of this.ghosts) {
        const dx = g.x - ex, dy = g.y - ey, dz = g.z - ez, d = Math.hypot(dx, dy, dz);
        if (d < 0.01) continue;
        const dot = (dx * a.x + dy * a.y + dz * a.z) / d, ang = Math.acos(Math.min(1, dot));
        const sizeSlack = Math.atan2(g.def.size * 0.5, d);
        if (d < T.lightRange + m.beam && ang < T.lightCone + sizeSlack && g.immune <= 0 && lineClear(this.floor, ex, ez, g.x, g.z)) {
          g.lit = true;
          if (g.mode === 'sleep') { g.mode = 'idle'; g.t = 0.6; this.emit({ k: 'wake', gid: g.id }); }
          if (g.stunT <= 0) {
            g.stunAcc += dt * T.stunRate * (1 + m.beam * 0.12) * (g.kind === 'boss' ? 0.45 : 1);
            if (g.stunAcc >= 1) this.stunGhost(g, h.pid);
          }
        }
        if (h.suck && h.hold < 0 && g.stunT > 0 && d < T.suckRange && ang < T.suckCone + sizeSlack) {
          const turbo = h.turbo > 0;
          g.suckers += turbo ? 2 : 1;
          g.power += T.suckPower * m.tank * (turbo ? 2.5 : 1);
          g.sx += ex + a.x * 0.8; g.sy += ey + a.y * 0.8 - 0.25; g.sz += ez + a.z * 0.8;
          g.firstBy = g.firstBy || h.pid;
          (g.byList || (g.byList = new Set())).add(h.pid);
        }
      }
    }
    for (const g of this.ghosts) {
      if (g.stunAcc > 0 && !g.lit) g.stunAcc = Math.max(0, g.stunAcc - dt * 0.6);
      if (!g.suckers) { g.cap = Math.max(0, g.cap - dt * 0.25); g.firstBy = null; g.byList = null; continue; }
      const need = Math.min(g.def.need, Math.max(1, standing));
      const n = g.byList.size;
      const sx = g.sx / n, sy = g.sy / n, sz = g.sz / n;
      if (g.suckers >= need) {
        g.cap += dt * g.power / g.def.hp;
        const k = Math.min(1, dt * (1.2 + g.cap * 3));
        g.x += (sx - g.x) * k * 0.6; g.y += (sy - g.y) * k * 0.6; g.z += (sz - g.z) * k * 0.6;
        if (g.cap >= 1) this.captureGhost(g);
      } else {
        g.needMore = need;
        if (!g.needT || g.needT <= 0) { this.emit({ k: 'need', gid: g.id, n: need, by: [...g.byList] }); g.needT = 2.5; }
      }
    }
  }

  captureGhost(g) {
    const by = [...(g.byList || [])];
    if (g.kind === 'boss' && g.hp > 1) {
      g.hp -= 1; g.cap = 0; g.stunT = 0; g.stunAcc = 0; g.immune = 2.5; g.mode = 'recover'; g.t = 1.5;
      this.emit({ k: 'roar', gid: g.id, hp: g.hp, x: r2(g.x), y: r2(g.y), z: r2(g.z) });
      for (let i = 0; i < 2; i++) this.spawnGhost('wisp', g.x + this.rng.range(-2, 2), g.z + this.rng.range(-2, 2));
      return;
    }
    g.gone = true;
    for (const pid of by) { const h = this.hunters.get(pid); if (h) h.stats.caught += 1 / by.length; }
    // caught creatures go straight into the team's bag; cash them in at a pad
    const v = Math.round(g.def.bounty * (1 + 0.1 * (this.up.pad || 0)));
    this.bag += v;
    for (const pid of by) { const h = this.hunters.get(pid); if (h) h.stats.hauled += v / by.length; }
    this.emit({ k: 'cap', gid: g.id, kind: g.kind, v, bag: Math.round(this.bag), by, x: r2(g.x), y: r2(g.y), z: r2(g.z) });
  }

  // creatures keep turning up: slowly at first, faster the longer you stay, and fast once you head for the van
  stepRespawn(dt) {
    const f = this.floor;
    // the idle timer: everything that is still asleep wakes up
    if (this.levelT >= this.wakeAt && !this.wokeAll) { this.wokeAll = true; for (const g of this.ghosts) if (g.mode === 'sleep') { g.mode = 'idle'; g.t = this.rng.range(0, 3); } this.emit({ k: 'stir' }); }
    if (this.levelT < this.quiet) return;
    // the level's own creatures arrive one at a time, far from the team and out of sight, and hide
    if (this.qi < this.queue.length) {
      this.spawnT -= dt;
      if (this.spawnT > 0) return;
      const q = this.queue[this.qi];
      const live = [...this.hunters.values()].filter((h) => !h.down);
      const seenAt = (x, z) => live.some((h) => Math.hypot(h.x - x, h.z - z) < 7 || (Math.hypot(h.x - x, h.z - z) < 14 && lineClear(f, h.x, h.z, x, z)));
      let sx = q.x, sz = q.z;
      if (seenAt(sx, sz) && !this.forceSpawn) {
        // its hiding place is in view: use the room farthest from everyone instead
        let best = null, bd = -1;
        for (const r of f.rooms) {
          if (r.start) continue;
          const cx = r.x0 + f.S / 2, cz = r.z0 + f.S / 2;
          const d = Math.min(...live.map((h) => Math.hypot(h.x - cx, h.z - cz)));
          if (d > bd) { bd = d; best = { x: cx + this.rng.range(-2, 2), z: cz + this.rng.range(-2, 2) }; }
        }
        if (!best || bd < 5) { this.spawnT = 2; return; }
        [sx, sz] = collideCircle(f, best.x, best.z, 0.6);
      }
      this.qi++;
      this.spawnT = Math.max(5, (q.kind === 'boss' ? 6 : 16) - this.n) * this.rng.range(0.8, 1.2);
      if (this.ghosts.length >= 14) return;
      const g = this.newGhost(q.kind, sx, sz, q.id);
      if (!this.wokeAll) { g.mode = 'sleep'; g.y = g.def.ground ? g.def.size * 0.5 : 0.7; }
      this.ghosts.push(g);
      this.respawnT = this.respawnGap();
      return;
    }
    this.respawnT -= dt;
    if (this.respawnT > 0) return;
    this.respawnT = this.leaving ? 9 : this.respawnGap();
    const threats = this.ghosts.filter((g) => !g.def.shy).length;
    if (this.ghosts.length >= 6 + this.n || (this.leaving && threats >= 3 + Math.floor(this.n / 2))) return;
    const S = f.S;
    const busy = (r) => [...this.hunters.values()].some((h) => !h.down && Math.abs(h.x - (r.x0 + S / 2)) < S * 0.8 && Math.abs(h.z - (r.z0 + S / 2)) < S * 0.8);
    const rooms = f.rooms.filter((r) => !r.start && !busy(r) && (this.leaving ? r.d <= 2 : r.d >= 1));
    const room = rooms.length ? this.rng.pick(rooms) : null; if (!room) return;
    const late = this.danger > 0.5;
    const kind = this.leaving ? this.rng.pick(this.n >= 3 ? ['imp', 'brute', 'blob'] : ['imp', 'imp', 'blob'])
      : this.rng.pick(late ? ['imp', 'blob', 'puff', this.n >= 3 ? 'brute' : 'imp'] : ['wisp', 'puff', 'imp']);
    this.spawnGhost(kind, room.x0 + S / 2 + this.rng.range(-1.5, 1.5), room.z0 + S / 2 + this.rng.range(-1.5, 1.5));
  }

  spawnGhost(kind, x, z) {
    if (this.ghosts.length >= 14) return;
    const f = this.floor;
    x = Math.max(0.5, Math.min(f.worldW - 0.5, x)); z = Math.max(0.5, Math.min(f.worldD - 0.5, z));
    const g = this.newGhost(kind, x, z, this.nextGhostId++);
    [g.x, g.z] = collideCircle(f, g.x, g.z, g.def.size * 0.45);
    this.ghosts.push(g);
  }

  stepGhost(g, dt) {
    const f = this.floor, def = g.def;
    g.t -= dt; g.immune = Math.max(0, g.immune - dt); g.needT = (g.needT || 0) - dt;
    const bob = Math.sin(performance.now() / 600 + g.id) * 0.15;
    if (g.stunT > 0) {
      g.stunT -= dt;
      if (g.stunT <= 0) {
        if (g.suckers) { g.cap *= 0.5; this.emit({ k: 'free', gid: g.id }); }
        g.immune = 1.2; g.mode = 'recover'; g.t = 0.8;
      }
      if (!g.suckers) { g.vx *= 0.9; g.vz *= 0.9; g.x += g.vx * dt * 0.3; g.z += g.vz * dt * 0.3; g.y += ((def.ground ? def.size * 0.5 : 1.3 + bob * 0.3) - g.y) * dt * (def.ground ? 6 : 2); }
      return;
    }
    // asleep and hidden: breathe in place until a hunter comes close (or the idle timer runs out)
    if (g.mode === 'sleep') {
      g.vx = g.vz = 0;
      g.y += ((def.ground ? def.size * 0.5 : 0.75) - g.y) * dt * 2;
      for (const h of this.hunters.values()) {
        if (h.down) continue;
        const d = Math.hypot(h.x - g.x, h.z - g.z);
        if (d < 2 || (d < T.wakeRange && lineClear(f, h.x, h.z, g.x, g.z))) { g.mode = 'idle'; g.t = 0.8; g.face = Math.atan2(-(h.x - g.x), -(h.z - g.z)); this.emit({ k: 'wake', gid: g.id }); break; }
      }
      return;
    }
    // pick a target: the nearest standing hunter outside the van (shy ones run away instead)
    const danger = this.danger;
    let best = null, bd = def === GHOSTS.boss ? 18 : def.shy ? 6.5 : 6 + danger * 7;
    for (const h of this.hunters.values()) {
      if (h.down || inElevator(f, h.x, h.z)) continue;
      const d = Math.hypot(h.x - g.x, h.z - g.z);
      if (d < bd) { bd = d; best = h; }
    }
    let tx = g.wx, tz = g.wz, speed = def.speed * 0.4;
    if (def.shy) {
      if (best) { const dx = g.x - best.x, dz = g.z - best.z, l = Math.hypot(dx, dz) || 1; tx = g.x + (dx / l) * 4; tz = g.z + (dz / l) * 4; speed = def.speed * (g.kind === 'gold' ? 1 : 0.75); }
      else if (g.t <= 0) { g.wx = this.rng.range(1, f.worldW - 1); g.wz = this.rng.range(1, f.worldD - 1); g.t = 3; }
    } else if (g.mode === 'wind') {
      speed = 0; if (g.t <= 0) { g.mode = 'swoop'; g.t = 0.4; }
    } else if (g.mode === 'swoop') {
      g.x += g.vx * dt; g.z += g.vz * dt; g.y += ((def.ground ? def.size * 0.5 : 1.1) - g.y) * dt * 6;
      if (def.ground) [g.x, g.z] = collideCircle(f, g.x, g.z, def.size * 0.4);
      for (const h of this.hunters.values()) {
        if (h.down || h.inv > 0 || this.inWard(h.x, h.z) || inElevator(f, h.x, h.z)) continue;
        if (Math.hypot(h.x - g.x, h.z - g.z) < 0.6 + def.size * 0.45 && def.dmg) this.hitHunter(h, g);
      }
      if (g.t <= 0) { g.mode = 'recover'; g.t = 1.1; }
      this.keepInside(g); return;
    } else if (g.mode === 'recover') {
      speed = def.speed * 0.3; if (best) { tx = g.x + (g.x - best.x); tz = g.z + (g.z - best.z); }
      if (g.t <= 0) g.mode = 'idle';
    } else if (best && def.dmg) {
      tx = best.x; tz = best.z; speed = def.speed * (0.55 + 0.5 * danger);
      if (bd < 2.4 + def.size * 0.5 && !this.inWard(best.x, best.z)) {
        // a clear wind-up before every attack; longer while the level is still calm
        g.mode = 'wind'; g.t = (g.kind === 'boss' ? 0.9 : 0.7) + (1 - danger) * 0.5;
        const dx = best.x - g.x, dz = best.z - g.z, l = Math.hypot(dx, dz) || 1;
        g.vx = (dx / l) * 8.5; g.vz = (dz / l) * 8.5; g.face = Math.atan2(-dx, -dz);
        this.emit({ k: 'wind', gid: g.id });
      }
    } else if (g.t <= 0) {
      g.wx = Math.max(1, Math.min(f.worldW - 1, g.x + this.rng.range(-5, 5))); g.wz = Math.max(1, Math.min(f.worldD - 1, g.z + this.rng.range(-5, 5))); g.t = this.rng.range(2, 4);
    }
    if (g.kind === 'boss') { g.summon -= dt; if (g.summon <= 0) { g.summon = 10; this.spawnGhost('wisp', g.x, g.z); this.emit({ k: 'summon', gid: g.id }); } }
    const dx = tx - g.x, dz = tz - g.z, l = Math.hypot(dx, dz);
    if (l > 0.1 && speed > 0) {
      g.vx += ((dx / l) * speed - g.vx) * Math.min(1, dt * 3); g.vz += ((dz / l) * speed - g.vz) * Math.min(1, dt * 3);
      g.face = Math.atan2(-g.vx, -g.vz);
    } else { g.vx *= 0.9; g.vz *= 0.9; }
    g.x += g.vx * dt; g.z += g.vz * dt;
    if (def.ground) { [g.x, g.z] = collideCircle(f, g.x, g.z, def.size * 0.4); g.y += (def.size * 0.5 - g.y) * dt * 8; }
    else if (g.kind !== 'boss') [g.x, g.z] = collideCircle(f, g.x, g.z, def.size * 0.35, Math.max(1.0, g.y - 0.2), g.y + 0.3);
    if (g.z > f.cab.z0 - 0.4 - def.size * 0.4) { g.z = f.cab.z0 - 0.4 - def.size * 0.4; g.vz = Math.min(0, g.vz); } // never into the van bay
    else g.y += (1.45 + bob + (g.kind === 'boss' ? 0.5 : 0) - g.y) * dt * 3;
    // wards push ghosts out
    for (const w of this.wards) {
      const wx = g.x - w.x, wz = g.z - w.z, wd = Math.hypot(wx, wz);
      if (wd < w.r + def.size * 0.4 && wd > 0.01) { g.x = w.x + (wx / wd) * (w.r + def.size * 0.4); g.z = w.z + (wz / wd) * (w.r + def.size * 0.4); if (g.mode === 'wind') g.mode = 'recover'; }
    }
    // keep ghosts from stacking
    for (const o of this.ghosts) {
      if (o === g || o.gone) continue;
      const ox = g.x - o.x, oz = g.z - o.z, od = Math.hypot(ox, oz), min = (g.def.size + o.def.size) * 0.45;
      if (od < min && od > 0.01) { g.x += (ox / od) * (min - od) * 0.5; g.z += (oz / od) * (min - od) * 0.5; }
    }
    this.keepInside(g);
  }

  keepInside(g) { const f = this.floor; g.x = Math.max(0.4, Math.min(f.worldW - 0.4, g.x)); g.z = Math.max(0.4, Math.min(f.worldD - 0.4 - g.def.size * 0.4, g.z)); }
  inWard(x, z) { return this.wards.some((w) => Math.hypot(x - w.x, z - w.z) < w.r); }

  hitHunter(h, g) {
    h.hp -= g.def.dmg; h.inv = 1.2;
    const dx = h.x - g.x, dz = h.z - g.z, l = Math.hypot(dx, dz) || 1;
    this.emit({ k: 'hit', pid: h.pid, dx: r2(dx / l), dz: r2(dz / l), gid: g.id });
    if (h.bot) { h.x += (dx / l) * 1.2; h.z += (dz / l) * 1.2; [h.x, h.z] = collideCircle(this.floor, h.x, h.z, T.playerR); }
    if (h.hp <= 0) {
      // out of hearts: the hunter falls apart and leaves their head behind; a teammate standing by it brings them back
      h.hp = 0; h.down = true; h.revive = 0; h.suck = false;
      const head = { id: this.nextLootId++, kind: 'head', ghost: null, owner: h.pid, x: h.x, y: 1.1, z: h.z, value: 0, base: 1,
        vx: (dx / l) * 2, vy: 3.5, vz: (dz / l) * 2, ry: h.yaw, holders: [], gone: false, inZone: false, onPad: -1, bumpT: 99, last: null };
      this.loot.push(head); h.head = head.id;
      this.emit({ k: 'down', pid: h.pid, lid: head.id, x: r2(h.x), z: r2(h.z) });
    }
    if (g.mode !== undefined) { g.mode = 'recover'; g.t = 1.2; }
  }

  // ---------- fallen hunters' heads: they just tumble and settle (nobody carries anything)
  stepLoot(dt) {
    const f = this.floor;
    for (const l of this.loot) {
      if (l.gone) continue;
      const def = LOOT[l.kind];
      l.vy -= T.lootGravity * dt;
      l.x += l.vx * dt; l.y += l.vy * dt; l.z += l.vz * dt;
      if (l.y < def.r) { l.y = def.r; l.vy = Math.abs(l.vy) > 1.5 ? -l.vy * 0.25 : 0; l.vx *= 0.82; l.vz *= 0.82; }
      [l.x, l.z] = collideCircle(f, l.x, l.z, def.r, l.y - def.r, l.y + def.r);
      l.x = Math.max(0.3, Math.min(f.worldW - 0.3, l.x));
      l.z = Math.max(0.3, Math.min(f.worldD + f.cab.d - 0.3, l.z));
    }
    this.loot = this.loot.filter((l) => !l.gone);
  }

  stepCages() {}

  // ---------- simple helper hunters for solo play and chumiboy's "friends"
  flowTo(x, z) {
    const { cell } = this.floor.grid;
    const k = Math.floor(x / cell) + ',' + Math.floor(z / cell);
    let ff = this.flowCache.get(k);
    if (!ff) { if (this.flowCache.size > 40) this.flowCache.clear(); ff = flowField(this.floor, x, z); this.flowCache.set(k, ff); }
    return ff;
  }

  stepBot(h, dt) {
    if (h.down) { h.suck = false; h.want = -1; return; }
    const f = this.floor, b = h.bot;
    b.think -= dt;
    if (b.think <= 0) {
      b.think = 0.5 + this.rng.next() * 0.3;
      const prev = b.goal;
      b.goal = this.botDecide(h);
      // give up on a creature it cannot get after a while (needs two vacuums, keeps slipping away)
      if (b.goal && b.goal.kind === 'ghost') {
        b.chase = prev && prev.kind === 'ghost' && prev.gid === b.goal.gid ? (b.chase || 0) + 0.6 : 0;
        if (b.chase > 16) { (b.ignore || (b.ignore = {}))[b.goal.gid] = this.levelT + 25; b.chase = 0; b.goal = null; b.think = 0; }
      }
    }
    const goal = b.goal || { kind: 'idle' };
    let mx = 0, mz = 0, look = null;
    h.suck = false;
    const go = (x, z, near) => {
      if (Math.hypot(x - h.x, z - h.z) < near) return true;
      const d = flowDir(f, this.flowTo(x, z), h.x, h.z);
      if (d) { mx = d.x; mz = d.z; } else { const l = Math.hypot(x - h.x, z - h.z) || 1; mx = (x - h.x) / l; mz = (z - h.z) / l; }
      return false;
    };
    if (goal.kind === 'ghost') {
      const g = this.ghosts.find((x) => x.id === goal.gid);
      if (g) {
        const d = Math.hypot(g.x - h.x, g.z - h.z);
        look = g;
        if (d > 5.5 || !lineClear(f, h.x, h.z, g.x, g.z)) go(g.x, g.z, 3);
        else if (d < 2.5) { mx = (h.x - g.x) / d; mz = (h.z - g.z) / d; }
        h.suck = g.stunT > 0 && d < T.suckRange - 0.5;
      }
      if (h.hold >= 0) h.want = -1;
    } else if (goal.kind === 'revive') {
      const l = this.loot.find((x) => x.id === goal.lid);
      if (l) { look = { x: l.x, y: 0.3, z: l.z }; go(l.x, l.z, 0.9); }
    } else if (goal.kind === 'pad') {
      go(goal.x, goal.z, 0.4);
    } else if (goal.kind === 'room') {
      if (go(goal.x, goal.z, 1.2)) { b.goal = null; b.think = 0; }
    } else if (goal.kind === 'follow') {
      const o = this.hunters.get(goal.pid); if (o) go(o.x, o.z, 3);
    } else if (goal.kind === 'elevator') {
      go(f.elevator.x, f.elevator.z, 0.9);
    }
    const sp = T.walk * this.mul.speed * 0.75 * (h.dash > 0 ? 1.4 : 1);
    if (mx || mz) {
      h.x += mx * sp * dt; h.z += mz * sp * dt;
      [h.x, h.z] = collideCircle(f, h.x, h.z, T.playerR);
    }
    // look at the goal, else where we walk
    let tyaw = h.yaw, tpitch = 0;
    if (look) {
      const dx = look.x - h.x, dz = look.z - h.z, dy = (look.y ?? 1) - (h.y + T.eye);
      tyaw = Math.atan2(-dx, -dz); tpitch = Math.atan2(dy, Math.hypot(dx, dz));
    } else if (mx || mz) tyaw = Math.atan2(-mx, -mz);
    let dyaw = tyaw - h.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    h.yaw += dyaw * Math.min(1, dt * 6); h.pitch += (tpitch - h.pitch) * Math.min(1, dt * 6);
    // bots use their ability when it clearly helps
    if (h.cd <= 0 && this.rng.next() < dt * 0.5) {
      const a = HUNTERS[h.h].ability;
      const ghostNear = this.ghosts.some((g) => Math.hypot(g.x - h.x, g.z - h.z) < 6);
      const friendDown = [...this.hunters.values()].some((o) => o.down && Math.hypot(o.x - h.x, o.z - h.z) < 5);
      if ((a === 'strobe' || a === 'ward' || a === 'turbo') && ghostNear) h.abSeq++;
      else if (a === 'mend' && (friendDown || h.hp < 2)) h.abSeq++;
      else if (a === 'lantern' && this.levelT > 20 && this.rng.next() < 0.1) h.abSeq++;
      else if (a === 'dash' && goal.kind === 'pad') h.abSeq++;
    }
  }

  botDecide(h) {
    const f = this.floor, b = h.bot, half = T.padSize / 2;
    if (this.leaving) return { kind: 'elevator' };
    // a fallen teammate nearby: go stand by their head
    for (const l of this.loot) if (l.kind === 'head' && Math.hypot(l.x - h.x, l.z - h.z) < 22) return { kind: 'revive', lid: l.id };
    // cash in: stand on the active pad while the team has creatures in the bag; switch one on when the bag can fill it
    const act = this.activePad;
    if (act && act.state === 'extracting') { if (Math.abs(h.x - act.x) < half && Math.abs(h.z - act.z) < half) return { kind: 'pad', x: act.x + half + 1, z: act.z }; }
    else if (act && this.bag > 0 && (this.bag >= act.need - act.got || this.qi >= this.queue.length)) return { kind: 'pad', x: act.x, z: act.z };
    else if (!act && this.bag > 0) {
      let best = null, bd = 1e9;
      for (const p of this.pads) if (p.state === 'idle') { const d = Math.hypot(p.x - h.x, p.z - h.z); if (d < bd) { bd = d; best = p; } }
      if (best && (this.bag >= best.need || (this.qi >= this.queue.length && this.ghosts.length === 0))) return { kind: 'pad', x: best.x, z: best.z };
    }
    let gBest = null, gd = 9;
    for (const g of this.ghosts) {
      if (b.ignore && b.ignore[g.id] > this.levelT) continue;
      const d = Math.hypot(g.x - h.x, g.z - h.z);
      const bonus = g.stunT > 0 ? -3 : 0;
      if (d + bonus < gd && (d < 4 || lineClear(f, h.x, h.z, g.x, g.z))) { gd = d + bonus; gBest = g; }
    }
    if (gBest) return { kind: 'ghost', gid: gBest.id };
    // explore: walk to a room nobody is in, a different one every so often
    const S = f.S;
    const rooms = f.rooms.filter((r) => !r.start && ![...this.hunters.values()].some((o) => o !== h && Math.abs(o.x - (r.x0 + S / 2)) < S / 2 && Math.abs(o.z - (r.z0 + S / 2)) < S / 2));
    if (rooms.length) { const r = rooms[(h.slot * 7 + Math.floor(this.levelT / 25)) % rooms.length]; return { kind: 'room', x: r.x0 + S / 2, z: r.z0 + S / 2 }; }
    const lead = [...this.hunters.values()].find((o) => o.ctrl !== 'bot' && !o.down);
    return lead ? { kind: 'follow', pid: lead.pid } : { kind: 'idle' };
  }

  // ---------- floor transitions and shop
  leaveFloor() {
    const bonus = Math.round(this.bag); this.gold += bonus; this.bag = 0; // extra catches beyond the quota still pay
    const col = this.pads.reduce((a, p) => a + p.got, 0) + bonus;
    this.lastFloor = { n: this.n, type: this.type, collected: col, quota: this.floor.quota, name: this.floor.themeName, bonus };
    this.emit({ k: 'lift', col });
    this.phase = 'lift'; this.liftT = T.liftTime;
  }
  afterLift() {
    if (this.n >= this.tower) return this.finish(true, 'top');
    this.phase = 'shop'; this.shopT = T.shopTime;
    for (const h of this.hunters.values()) { h.ready = 0; h.hold = -1; h.want = -1; }
  }
  stepShop(dt) {
    this.shopT -= dt;
    for (const h of this.hunters.values()) {
      if (h.buySeq > h.lastBuy) { h.lastBuy = h.buySeq; this.buy(h, h.buyItem); }
    }
    const humans = [...this.hunters.values()].filter((h) => h.ctrl !== 'bot');
    const allReady = humans.length > 0 && humans.every((h) => h.ready === this.n + 1);
    if (allReady || this.shopT <= 0) this.startFloor(this.n + 1);
  }
  buy(h, id) {
    const item = SHOP.find((s) => s.id === id);
    if (!item) return;
    const owned = this.up[id] || 0, price = shopPrice(item, id === 'heal' ? 0 : owned);
    if (this.gold < price || owned >= item.max) return;
    this.gold -= price; this.up[id] = owned + 1;
    if (id === 'heal') for (const o of this.hunters.values()) o.hp = T.maxHearts;
    this.emit({ k: 'buy', pid: h.pid, item: id });
  }
  lose(reason) { this.finish(false, reason); }
  finish(win, reason) {
    this.phase = win ? 'win' : 'lose';
    this.result = { win, reason, n: this.n, gold: this.gold, stats: [...this.hunters.values()].map((h) => ({ name: h.name, h: h.h, ...h.stats, caught: Math.round(h.stats.caught * 10) / 10 })) };
    this.emit({ k: win ? 'win' : 'lose', reason });
  }


  // Rebuild this sim from a network snapshot so a guest can take over as host.
  adoptSnapshot(snap) {
    this.runSeed = snap.seed;
    this.tower = snap.tot;
    this.n = snap.n;
    this.type = snap.ty;
    this.prevType = snap.ty;
    this.gold = snap.gold || 0;
    this.up = { ...this.up, ...(snap.up || {}) };
    this.phase = snap.ph;
    this.result = snap.res || null;
    this.shopT = snap.shopT || 0;
    this.liftT = snap.liftT || 0;
    this.lastFloor = snap.lf || null;
    this.revealT = snap.rv || 0;
    this.depart = snap.dep || 0;
    this.floor = buildFloor({ runSeed: this.runSeed, n: this.n, players: snap.np || Object.keys(snap.h || {}).length || this.hunters.size, tower: this.tower });
    this.bag = snap.bg || 0; this.quiet = snap.qt || 30; this.qi = snap.qi || 0; this.spawnT = snap.st || 0;
    { const rank = (g) => (g.kind === 'boss' ? 2 : GHOSTS[g.kind].shy ? 0 : 1); this.queue = this.floor.ghosts.map((g, i) => ({ ...g, i })).sort((a, b) => rank(a) - rank(b) || a.i - b.i); }
    this.levelT = snap.lt || 0; this.wakeAt = snap.wk || 60; this.leaving = !!snap.lv; this.wokeAll = this.levelT >= this.wakeAt;
    const pd = new Map((snap.pd || []).map((q) => [q[0], q]));
    this.pads = this.floor.pads.map((q) => { const r = pd.get(q.id); return { ...q, state: r ? ['idle', 'active', 'extracting', 'done'][r[1]] : 'idle', got: r ? r[2] : 0, t: r ? r[3] : 0 }; });
    this.flowCache.clear();
    this.elevFlow = flowField(this.floor, this.floor.elevator.x, this.floor.elevator.z);

    this.opens = new Map((this.floor.opens || []).map((o) => [o.id, { id: o.id, open: 0, popped: 0, looted: 0 }]));
    for (const row of (snap.op || [])) {
      const st = this.opens.get(row[0]);
      if (st) { st.open = row[1] ? 1 : 0; st.popped = row[2] ? 1 : 0; st.looted = row[3] ? 1 : 0; }
    }
    this.ghosts = (snap.g || []).map((row) => {
      const [id, ki, x, y, z, face, flags, cap, hp, stunAcc] = row;
      const g = this.newGhost(GHOST_KINDS[ki] || 'wisp', x, z, id);
      g.y = y; g.face = face; g.cap = (cap || 0) / 100; g.hp = hp;
      g.stunAcc = (stunAcc || 0) / 100; g.stunT = (flags & 1) ? Math.max(0.4, T.stunTime * 0.5) : 0;
      g.mode = (flags & 32) ? 'sleep' : (flags & 8) ? 'swoop' : (flags & 4) ? 'wind' : 'idle';
      g.needMore = !!(flags & 16);
      return g;
    });
    this.nextGhostId = Math.max(this.floor.ghosts.length, this.ghosts.reduce((m, g) => Math.max(m, g.id), -1) + 1);

    const holding = {};
    for (const [pid, row] of Object.entries(snap.h || {})) {
      const lid = row[8];
      if (lid >= 0) { (holding[lid] || (holding[lid] = [])).push(pid); }
    }
    this.loot = (snap.l || []).map((row) => {
      const [id, x, y, z, ry, value, , inZone, ki, gi, , owner] = row;
      const ghost = GHOST_KINDS[gi] || 'wisp';
      const kind = LOOT_KINDS[ki] || GHOSTS[ghost].jar;
      return { id, kind, ghost: kind === 'head' ? null : ghost, owner: owner || null, x, y, z, ry, value, base: kind === 'head' ? 1 : GHOSTS[ghost].bounty, vx: 0, vy: 0, vz: 0,
        holders: holding[id] || [], gone: false, inZone: !!inZone, onPad: -1, bumpT: kind === 'head' ? 99 : 0.5, last: (holding[id] || [])[0] || null };
    });
    this.nextLootId = this.loot.reduce((m, l) => Math.max(m, l.id), -1) + 1;
    this.respawnT = this.respawnGap();

    this.cages = [];
    this.wards = (snap.w || []).map(([x, z, t, r]) => ({ x, z, t, r }));

    const seenH = new Set();
    for (const [pid, row] of Object.entries(snap.h || {})) {
      seenH.add(pid);
      let h = this.hunters.get(pid);
      if (!h) { this.addHunter({ pid, name: row[0], h: row[1], ctrl: row[2] ? 'bot' : 'remote' }); h = this.hunters.get(pid); }
      const [name, hi, bot, hp, down, cd, turbo, revive, hold, slot, x, y, z, yaw, pitch, suck, ready, dash] = row;
      Object.assign(h, { name, h: hi, ctrl: bot ? 'bot' : h.ctrl, bot: bot ? (h.bot || { think: 0, goal: null }) : null,
        hp, down: !!down, cd, turbo: turbo ? 6 : 0, revive, hold, slot, x, y, z, yaw, pitch,
        suck: !!suck, ready, dash: dash ? 2 : 0, want: hold, inv: 0 });
      const hd = this.loot.find((l) => l.kind === 'head' && l.owner === pid); h.head = hd ? hd.id : -1;
    }
    for (const pid of [...this.hunters.keys()]) if (!seenH.has(pid)) this.hunters.delete(pid);

    this.events = (snap.e || []).slice();
    this.eid = this.events.reduce((m, e) => Math.max(m, e.id || 0), 0);
  }

  // ---------- the snapshot sent to guests (and read by the host's own renderer)
  // hunter rows in the snapshot are arrays; HI names each slot (see the export below)
  snapshot() {
    const hs = {};
    for (const h of this.hunters.values()) hs[h.pid] = [h.name, h.h, h.ctrl === 'bot' ? 1 : 0, h.hp, h.down ? 1 : 0, r2(h.cd), h.turbo > 0 ? 1 : 0, r2(h.revive), h.hold, h.slot,
      r2(h.x), r2(h.y), r2(h.z), r2(h.yaw), r2(h.pitch), h.suck ? 1 : 0, h.ready, h.dash > 0 ? 1 : 0];
    return {
      ph: this.phase, n: this.n, tot: this.tower, ty: this.type, seed: this.runSeed, np: this.hunters.size,
      bg: Math.round(this.bag), qt: r2(this.quiet), qi: this.qi, st: r2(this.spawnT),
      lt: Math.round(this.levelT * 10) / 10, wk: Math.round(this.wakeAt * 10) / 10, lv: this.leaving ? 1 : 0, dg: r2(this.danger),
      col: this.collected, gold: this.gold, up: this.up, rv: r2(this.revealT), dep: r2(this.depart),
      // pads: id, state (0 idle 1 active 2 extracting 3 done), value on it, extract timer
      pd: (this.pads || []).map((q) => [q.id, ['idle', 'active', 'extracting', 'done'].indexOf(q.state), q.got, r2(q.t)]),
      shopT: this.phase === 'shop' ? Math.round(this.shopT) : 0, liftT: this.phase === 'lift' ? Math.round(this.liftT * 10) / 10 : 0,
      lf: this.lastFloor || null, res: this.result,
      h: hs,
      g: this.ghosts.map((g) => [g.id, GHOST_KINDS.indexOf(g.kind), r2(g.x), r2(g.y), r2(g.z), r2(g.face), (g.stunT > 0 ? 1 : 0) | (g.suckers ? 2 : 0) | (g.mode === 'wind' ? 4 : 0) | (g.mode === 'swoop' ? 8 : 0) | (g.needMore && g.suckers && g.suckers < g.needMore ? 16 : 0) | (g.mode === 'sleep' ? 32 : 0), Math.round(g.cap * 100), g.hp, Math.round(Math.min(1, g.stunAcc) * 100)]),
      // jar rows: id, x, y, z, ry, value, holders, on active pad, container kind, creature kind, crack %, head owner
      l: this.loot.filter((l) => !l.gone).map((l) => [l.id, r2(l.x), r2(l.y), r2(l.z), r2(l.ry), l.value, l.holders.length, l.inZone ? 1 : 0,
        LOOT_KINDS.indexOf(l.kind), GHOST_KINDS.indexOf(l.ghost), l.kind === 'head' ? 0 : Math.round((1 - l.value / l.base) * 100), l.owner || '']),
      op: [...this.opens.values()].filter((o) => o.open || o.popped || o.looted).map((o) => [o.id, o.open ? 1 : 0, o.popped ? 1 : 0, o.looted ? 1 : 0]),
      c: this.cages.map((c) => [c.id, Math.round(c.prog * 100), c.freed ? 1 : 0]),
      w: this.wards.map((w) => [r2(w.x), r2(w.z), r2(w.t), w.r]),
      e: this.events.slice(-30),
    };
  }
}

// slot names for a hunter row in snapshot().h
export const HI = { name: 0, h: 1, bot: 2, hp: 3, down: 4, cd: 5, turbo: 6, revive: 7, hold: 8, slot: 9, x: 10, y: 11, z: 12, yaw: 13, pitch: 14, suck: 15, ready: 16, dash: 17 };
