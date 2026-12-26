// High-speed 60fps 2D Canvas renderer for 10,080 Romans + 10,000 Enemies
// Pre-rendered Mediterranean valley terrain + batched/individual soldier squares + zero map clutter
import { WORLD_W, WORLD_H } from "./scenarios.js";

export class BattleRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.terrainCanvas = null;
    this.terrainScenarioId = null;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
  }

  resize(width, height) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.floor(width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(height * this.dpr));
    this.canvas.style.width = width + "px";
    this.canvas.style.height = height + "px";
  }

  _buildTerrain(scenario) {
    const scale = 0.5; // 1800 x 1200 offscreen canvas scaled 2x
    const c = document.createElement("canvas");
    c.width = Math.floor(WORLD_W * scale);
    c.height = Math.floor(WORLD_H * scale);
    const g = c.getContext("2d");
    g.scale(scale, scale);

    // Sunlit Mediterranean valley base gradient
    const bg = g.createLinearGradient(0, 0, 0, WORLD_H);
    bg.addColorStop(0, "#9f9468");
    bg.addColorStop(0.22, "#b5a676");
    bg.addColorStop(0.5, "#c3b282");
    bg.addColorStop(0.78, "#b6a575");
    bg.addColorStop(1, "#9c8f63");
    g.fillStyle = bg;
    g.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle organic meadow/soil patches
    for (let i = 0; i < 110; i++) {
      const px = ((i * 397) % 3400) + 100;
      const py = ((i * 613) % 2200) + 100;
      const rx = 90 + (i % 5) * 45;
      const ry = 60 + (i % 4) * 30;
      g.fillStyle = i % 2 === 0 ? "rgba(132, 146, 86, 0.14)" : "rgba(156, 132, 92, 0.13)";
      g.beginPath();
      g.ellipse(px, py, rx, ry, (i % 7) * 0.4, 0, Math.PI * 2);
      g.fill();
    }

    // Elevation hills & crisp contour lines
    scenario.hills.forEach((h) => {
      for (let ring = 3; ring >= 1; ring--) {
        const f = ring / 3;
        g.fillStyle = ring === 1 ? "rgba(186, 170, 126, 0.28)" : "rgba(166, 150, 108, 0.16)";
        g.beginPath();
        g.ellipse(h.x, h.y, h.rx * f, h.ry * f, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = "rgba(92, 78, 52, 0.22)";
        g.lineWidth = 2.5;
        g.stroke();
      }
    });

    // Dusty Roman valley road running north-south through the center
    g.save();
    g.strokeStyle = "rgba(196, 176, 138, 0.55)";
    g.lineWidth = 54;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(1800, 60);
    g.bezierCurveTo(1760, 720, 1840, 1550, 1800, WORLD_H - 60);
    g.stroke();
    g.strokeStyle = "rgba(148, 126, 90, 0.35)";
    g.lineWidth = 2;
    g.setLineDash([18, 14]);
    g.stroke();
    g.restore();

    // Optional river with shallow sandy fords
    if (scenario.river) {
      const r = scenario.river;
      g.fillStyle = "#5f8a9e";
      g.fillRect(0, r.y - r.width / 2, WORLD_W, r.width);
      g.fillStyle = "#76a3b8";
      g.fillRect(0, r.y - r.width * 0.26, WORLD_W, r.width * 0.52);

      // Sandy crossing fords
      r.fords.forEach((fx) => {
        g.fillStyle = "rgba(196, 179, 132, 0.72)";
        g.fillRect(fx - r.fordWidth / 2, r.y - r.width * 0.52, r.fordWidth, r.width * 1.04);
      });

      // Riverbanks
      g.strokeStyle = "rgba(88, 74, 52, 0.45)";
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(0, r.y - r.width / 2);
      g.lineTo(WORLD_W, r.y - r.width / 2);
      g.moveTo(0, r.y + r.width / 2);
      g.lineTo(WORLD_W, r.y + r.width / 2);
      g.stroke();
    }

    // Olive tree groves
    scenario.groves.forEach((gr) => {
      for (let t = 0; t < 16; t++) {
        const ang = (t / 16) * Math.PI * 2 + (t % 3) * 0.4;
        const rad = gr.r * (0.2 + ((t * 37) % 80) / 100);
        const tx = gr.x + Math.cos(ang) * rad;
        const ty = gr.y + Math.sin(ang) * rad;
        const tr = 12 + (t % 4) * 4;
        g.fillStyle = "rgba(42, 48, 28, 0.22)";
        g.beginPath();
        g.arc(tx + 4, ty + 5, tr, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = t % 2 === 0 ? "#5c6f3e" : "#6b7e48";
        g.beginPath();
        g.arc(tx, ty, tr, 0, Math.PI * 2);
        g.fill();
      }
    });

    // Subtle battlefield border frame
    g.strokeStyle = "rgba(70, 56, 36, 0.35)";
    g.lineWidth = 8;
    g.strokeRect(40, 40, WORLD_W - 80, WORLD_H - 80);

    this.terrainCanvas = c;
    this.terrainScenarioId = scenario.id;
  }

  render(sim, cam, selectedId) {
    if (this.terrainScenarioId !== sim.scenario.id) {
      this._buildTerrain(sim.scenario);
    }

    const ctx = this.ctx;
    const vw = this.canvas.width / this.dpr;
    const vh = this.canvas.height / this.dpr;

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Dark parchment backdrop outside battlefield
    ctx.fillStyle = "#2b251c";
    ctx.fillRect(0, 0, vw, vh);

    // Camera transform
    ctx.translate(vw * 0.5, vh * 0.5);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);

    // Visible world bounds for fast culling
    const halfW = (vw * 0.5) / cam.zoom + 140;
    const halfH = (vh * 0.5) / cam.zoom + 140;
    const minX = cam.x - halfW;
    const maxX = cam.x + halfW;
    const minY = cam.y - halfH;
    const maxY = cam.y + halfH;

    // 1) Pre-rendered terrain
    ctx.drawImage(this.terrainCanvas, 0, 0, WORLD_W, WORLD_H);

    // 2) Fallen soldier marks
    if (sim.fallen.length > 0 && cam.zoom >= 0.42) {
      for (let i = 0; i < sim.fallen.length; i++) {
        const f = sim.fallen[i];
        if (f.x < minX || f.x > maxX || f.y < minY || f.y > maxY) continue;
        ctx.fillStyle = f.side === "roman" ? "rgba(125, 42, 42, 0.35)" : "rgba(68, 48, 38, 0.35)";
        ctx.fillRect(f.x - 1.5, f.y - 1.5, 3, 3);
      }
    }

    // 3) Dust puffs under hooves
    for (let i = 0; i < sim.dust.length; i++) {
      const d = sim.dust[i];
      const a = (d.life / d.maxLife) * 0.35;
      ctx.fillStyle = `rgba(218, 202, 168, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r * (1.8 - d.life / d.maxLife), 0, Math.PI * 2);
      ctx.fill();
    }

    // 4) Subtle Leadership & General Courage Auras (only when selected or active)
    this._drawAuras(ctx, sim, selectedId);

    // 5) Faint dispatch lines for galloping messengers
    for (let i = 0; i < sim.messengers.length; i++) {
      const m = sim.messengers[i];
      const dest = m.returning ? sim.general : sim.unitById.get(m.targetId);
      if (!dest) continue;
      ctx.save();
      ctx.strokeStyle = m.returning ? "rgba(147, 197, 253, 0.32)" : "rgba(59, 130, 246, 0.65)";
      ctx.lineWidth = Math.max(2, 2.4 / cam.zoom);
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(dest.x, dest.y);
      ctx.stroke();
      ctx.restore();
    }

    // 6) All Combat Squares & Leaders (20,080+ soldiers!)
    const detailed = cam.zoom >= 0.56;
    for (let i = 0; i < sim.units.length; i++) {
      const u = sim.units[i];
      if (u.eliminated) continue;
      if (u.x < minX || u.x > maxX || u.y < minY || u.y > maxY) continue;
      if (u.isLeader) {
        this._drawLeader(ctx, u, selectedId === u.id, sim.time, cam.zoom);
      } else {
        this._drawSquare(ctx, u, selectedId === u.id, detailed, sim.time, cam.zoom);
      }
    }

    // 7) The Roman General on White Horse far behind the lines + waiting riders
    if (sim.general.alive) {
      this._drawGeneral(ctx, sim, selectedId === 0, cam.zoom);
    }

    // 8) Galloping Messengers
    for (let i = 0; i < sim.messengers.length; i++) {
      this._drawMessenger(ctx, sim.messengers[i], sim.time, cam.zoom);
    }

    // 9) Flying arrows & pilum javelins
    for (let i = 0; i < sim.projectiles.length; i++) {
      const p = sim.projectiles[i];
      if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;
      const frac = p.t / p.dur;
      const arc = Math.sin(frac * Math.PI) * (p.kind === "arrow" ? 24 : 11);
      const ang = Math.atan2(p.ty - p.sy, p.tx - p.sx);
      ctx.save();
      ctx.translate(p.x, p.y - arc);
      ctx.rotate(ang);
      ctx.strokeStyle = p.kind === "arrow" ? "#fef3c7" : "#cbd5e1";
      ctx.lineWidth = p.kind === "arrow" ? 1.5 : 2.1;
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(6, 0);
      ctx.stroke();
      ctx.restore();
    }

    // 10) Horn / Rally confirmation ring pulses
    for (let i = 0; i < sim.pulses.length; i++) {
      const p = sim.pulses[i];
      const frac = 1 - p.life / p.maxLife;
      const rad = p.r + (p.maxR - p.r) * frac;
      ctx.save();
      ctx.globalAlpha = (1 - frac) * 0.85;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(2.5, 3 / cam.zoom);
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  _drawAuras(ctx, sim, selectedId) {
    // General's personal command aura when selected
    if (sim.general.alive && selectedId === 0) {
      ctx.save();
      ctx.fillStyle = "rgba(59, 130, 246, 0.08)";
      ctx.strokeStyle = "rgba(59, 130, 246, 0.45)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(sim.general.x, sim.general.y, 245, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Selected Leader or Brave cohort aura
    const sel = sim.unitById.get(selectedId);
    if (sel && !sel.eliminated && sel.side === "roman" && (sel.isLeader || sel.isBrave)) {
      const r = sel.isLeader ? 165 : 195;
      ctx.save();
      ctx.fillStyle = "rgba(234, 179, 8, 0.09)";
      ctx.strokeStyle = "rgba(234, 179, 8, 0.55)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(sel.x, sel.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  _ringColorFor(u) {
    if (u.side === "enemy") {
      if (u.state === "ROUTING") return "rgba(239, 68, 68, 0.35)";
      if (u.isBrave) return "rgba(234, 179, 8, 0.65)";
      return "rgba(220, 38, 38, 0.72)";
    }
    // Roman color standard:
    // Blue = normal/yours, Green = encouraged/surging, Gold = Brave/Eagle/Rally, Red = hesitating/wavering
    if (u.state === "ROUTING" || u.state === "WAVERING" || u.state === "HESITATING") {
      return "rgba(239, 68, 68, 0.9)";
    }
    if (u.rallyGlow > 0 || u.isBrave) {
      return "rgba(234, 179, 8, 0.92)";
    }
    if (u.encouraged || u.state === "ENGAGING" || u.state === "MELEE") {
      return "rgba(34, 197, 94, 0.88)";
    }
    return "rgba(59, 130, 246, 0.82)";
  }

  _drawSquare(ctx, u, isSelected, detailed, time, zoom) {
    ctx.save();
    ctx.translate(u.x, u.y);
    ctx.rotate(u.angle + Math.PI / 2); // local -Y is forward

    const hw = u.width * 0.5;
    const hd = u.depth * 0.5;
    const ringColor = this._ringColorFor(u);

    // Subtle ground ring / border (no text clutter!)
    ctx.fillStyle = u.side === "roman" ? "rgba(30, 58, 95, 0.22)" : "rgba(95, 28, 28, 0.22)";
    ctx.fillRect(-hw - 3, -hd - 3, u.width + 6, u.depth + 6);

    ctx.strokeStyle = isSelected ? "#60a5fa" : ringColor;
    ctx.lineWidth = isSelected ? Math.max(3.5, 3.8 / zoom) : Math.max(1.8, 2.2 / zoom);
    if (u.state === "HESITATING") {
      // Subtle pulsing tension border when hesitating
      const pulse = 0.65 + Math.sin(time * 7) * 0.35;
      ctx.globalAlpha = pulse;
    }
    ctx.strokeRect(-hw - 3, -hd - 3, u.width + 6, u.depth + 6);
    ctx.globalAlpha = 1;

    // Pending messenger blue target indicator ring
    if (u.pendingOrder) {
      ctx.strokeStyle = "rgba(59, 130, 246, 0.85)";
      ctx.lineWidth = Math.max(2, 2.2 / zoom);
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(-hw - 8, -hd - 8, u.width + 16, u.depth + 16);
      ctx.setLineDash([]);
    }

    // Crisp individual soldiers (detailed when zoomed in, dense rank-and-file rows when zoomed out)
    const cols = u.cols;
    const rows = u.rows;
    const dx = u.width / Math.max(1, cols);
    const dy = u.depth / Math.max(1, rows);
    const isRoman = u.side === "roman";

    if (detailed) {
      // Draw EVERY single alive soldier in the square!
      const shieldColor = isRoman
        ? (u.isBrave ? "#991b1b" : u.type === "archers" ? "#2d5a3f" : u.type === "cavalry" ? "#1d4ed8" : "#b91c1c")
        : (u.isBrave ? "#581c87" : u.type === "archers" ? "#6b4f2a" : u.type === "cavalry" ? "#7c2d12" : "#7f1d1d");
      const helmColor = isRoman ? (u.isBrave ? "#fde047" : "#e2c286") : "#cbd5e1";

      const isMoving = u.state === "MARCHING" || u.state === "ENGAGING" || u.state === "ROUTING";
      const isHesitating = u.state === "HESITATING";
      const isMelee = u.state === "MELEE";

      const isCav = u.type === "cavalry";
      const baseFill = isCav ? (isRoman ? "#c49a6c" : "#6b4423") : shieldColor;
      const topFill = isCav ? shieldColor : helmColor;
      const bw = 3.2, bh = isCav ? 5.2 : 2.6;
      const tw = isCav ? 2.6 : 1.6, th = isCav ? 2.4 : 1.4;
      const t65 = time * 6.5, t5 = time * 5, t35 = time * 3.5, t12 = time * 12;

      // Pass 1: all shields / horse bodies in one fillStyle batch
      ctx.fillStyle = baseFill;
      for (let r = 0; r < rows; r++) {
        const baseY = -hd + (r + 0.5) * dy;
        const meleeRow = isMelee && r < 4;
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          if (idx >= u.aliveArr.length || u.aliveArr[idx] === 0) continue;
          const phase = u.phaseArr[idx];
          let ox = 0, oy = 0;
          if (isMoving) oy = Math.sin(t65 + phase) * 0.9;
          else if (isHesitating) { oy = Math.sin(t5 + phase) * 1.4; ox = Math.cos(t35 + phase) * 0.7; }
          else if (meleeRow) oy = -1.6 + Math.sin(t12 + phase) * 2.1;
          ctx.fillRect(-hw + (c + 0.5) * dx + ox - bw * 0.5, baseY + oy - bh * 0.5, bw, bh);
        }
      }

      // Pass 2: all helmets / riders in one fillStyle batch
      ctx.fillStyle = topFill;
      for (let r = 0; r < rows; r++) {
        const baseY = -hd + (r + 0.5) * dy;
        const meleeRow = isMelee && r < 4;
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          if (idx >= u.aliveArr.length || u.aliveArr[idx] === 0) continue;
          const phase = u.phaseArr[idx];
          let ox = 0, oy = 0;
          if (isMoving) oy = Math.sin(t65 + phase) * 0.9;
          else if (isHesitating) { oy = Math.sin(t5 + phase) * 1.4; ox = Math.cos(t35 + phase) * 0.7; }
          else if (meleeRow) oy = -1.6 + Math.sin(t12 + phase) * 2.1;
          ctx.fillRect(-hw + (c + 0.5) * dx + ox - tw * 0.5, baseY + oy - th * 0.5, tw, th);
        }
      }
    } else {
      // Zoomed-out overview: crisp rank-and-file soldier stripes reflecting live headcount
      const aliveRatio = u.aliveMen / Math.max(1, u.maxMen);
      const shieldFill = isRoman
        ? (u.isBrave ? "#b91c1c" : u.type === "archers" ? "#2f6b47" : u.type === "cavalry" ? "#2563eb" : "#a82424")
        : (u.isBrave ? "#6b21a8" : u.type === "archers" ? "#78572c" : u.type === "cavalry" ? "#9a3412" : "#7f1d1d");

      const visibleRows = Math.max(1, Math.ceil(rows * aliveRatio));
      const rowStep = u.depth / Math.max(1, rows);
      ctx.fillStyle = shieldFill;
      for (let r = 0; r < visibleRows; r += 2) {
        const y = -hd + r * rowStep;
        ctx.fillRect(-hw + 2, y, u.width - 4, Math.max(2.2, rowStep * 1.35));
      }

      // Gleaming front-rank shield edge so facing direction is unmistakable
      ctx.fillStyle = isRoman ? (u.isBrave ? "#fde047" : "#93c5fd") : "#fca5a5";
      ctx.fillRect(-hw + 1, -hd - 1, u.width - 2, 3.5);
    }

    // Tiny iconic standard/banner in center (no text!)
    if (u.isEagle) {
      // Gold Roman Aquila Eagle emblem
      ctx.fillStyle = "#eab308";
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#1c1507";
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(7, 2);
      ctx.lineTo(0, -1);
      ctx.lineTo(-7, 2);
      ctx.closePath();
      ctx.fill();
    } else if (u.isBrave) {
      ctx.fillStyle = "#eab308";
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(7, 5);
      ctx.lineTo(-7, 5);
      ctx.closePath();
      ctx.fill();
    } else if (u.type === "cavalry") {
      // Small diagonal lance slash icon
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-8, 6);
      ctx.lineTo(8, -6);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawLeader(ctx, u, isSelected, time, zoom) {
    ctx.save();
    ctx.translate(u.x, u.y);

    // Subtle gold leadership ring
    ctx.strokeStyle = isSelected ? "#60a5fa" : (u.side === "roman" ? "#eab308" : "#ef4444");
    ctx.lineWidth = Math.max(2.5, 2.8 / zoom);
    ctx.beginPath();
    ctx.arc(0, 0, 17, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(u.angle + Math.PI / 2);
    // Horse
    ctx.fillStyle = u.side === "roman" ? "#e5d5b8" : "#4a3321";
    ctx.beginPath();
    ctx.ellipse(0, 1, 6, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Plumed helmet / gold crest
    ctx.fillStyle = u.side === "roman" ? "#eab308" : "#dc2626";
    ctx.beginPath();
    ctx.arc(0, -2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(-2, -9, 4, 7);

    // Pending messenger indicator
    if (u.pendingOrder) {
      ctx.strokeStyle = "#3b82f6";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, 23 + Math.sin(time * 6) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawGeneral(ctx, sim, isSelected, zoom) {
    const g = sim.general;
    ctx.save();
    ctx.translate(g.x, g.y);

    // Distinct crisp Blue General ring on the rear ridge
    ctx.fillStyle = "rgba(59, 130, 246, 0.22)";
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isSelected ? "#93c5fd" : "#3b82f6";
    ctx.lineWidth = Math.max(3, 3.6 / zoom);
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.stroke();

    // Waiting messengers parked beside your General horse
    const avail = sim.getAvailableMessengers();
    for (let i = 0; i < avail; i++) {
      const a = Math.PI * 0.25 + (i / 6) * Math.PI * 1.5;
      const mx = Math.cos(a) * 38;
      const my = Math.sin(a) * 38;
      ctx.fillStyle = "#93c5fd";
      ctx.beginPath();
      ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // White armored warhorse + royal blue cloak + gold crest
    ctx.rotate(g.angle + Math.PI / 2);
    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 2, 8, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Royal blue commander cape
    ctx.fillStyle = "#2563eb";
    ctx.beginPath();
    ctx.moveTo(-8, 1);
    ctx.lineTo(8, 1);
    ctx.lineTo(10, 14);
    ctx.lineTo(-10, 14);
    ctx.closePath();
    ctx.fill();

    // Gold helmet
    ctx.fillStyle = "#fde047";
    ctx.beginPath();
    ctx.arc(0, -3, 6.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawMessenger(ctx, m, time, zoom) {
    ctx.save();
    ctx.translate(m.x, m.y);

    // Crisp blue courier beacon ring
    ctx.fillStyle = "rgba(59, 130, 246, 0.28)";
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(12, 11 / Math.sqrt(zoom)), 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = m.returning ? "#93c5fd" : "#3b82f6";
    ctx.lineWidth = Math.max(2, 2.4 / zoom);
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(12, 11 / Math.sqrt(zoom)), 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(m.angle + Math.PI / 2);
    // Galloping courier horse
    const stride = Math.sin(time * 18 + m.id) * 1.8;
    ctx.fillStyle = "#d9c29c";
    ctx.beginPath();
    ctx.ellipse(0, stride, 4.5, 9.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Blue courier tunic
    ctx.fillStyle = "#2563eb";
    ctx.beginPath();
    ctx.arc(0, -1, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
