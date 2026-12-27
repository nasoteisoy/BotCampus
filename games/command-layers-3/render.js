(function (global) {
  "use strict";

  const { WORLD_W, WORLD_H } = global.CL3_LEVELS;
  const { aliveCount } = global.CL3_SIM;

  let staticCanvas = null;
  let cachedLevelId = -1;
  let viewRot = 0;

  // Draw text/pills upright even when the portrait camera rotates the map.
  function upright(ctx, x, y, fn) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-viewRot);
    fn();
    ctx.restore();
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function pill(ctx, x, y, text, bg, fg) {
    upright(ctx, x, y, () => {
      ctx.font = "800 10px -apple-system, BlinkMacSystemFont, sans-serif";
      const w = ctx.measureText(text).width + 12;
      ctx.fillStyle = bg;
      ctx.strokeStyle = "rgba(15,18,24,0.85)";
      ctx.lineWidth = 1.4;
      roundRect(ctx, -w / 2, -8, w, 16, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = fg;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, 0.5);
    });
  }

  // Deterministic pseudo-random for painterly olive trees & sandstone speckles
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function buildStaticTerrain(level) {
    const c = document.createElement("canvas");
    c.width = WORLD_W;
    c.height = WORLD_H;
    const ctx = c.getContext("2d");
    const rand = mulberry32(level.id * 9973 + 42);

    // 1. Sunlit Mediterranean parchment/sandstone base
    const grad = ctx.createLinearGradient(0, 0, WORLD_W, WORLD_H);
    grad.addColorStop(0, "#e5d9bc");
    grad.addColorStop(0.55, "#d8c7a0");
    grad.addColorStop(1, "#cbb588");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle tactile paper/sandstone grain
    for (let i = 0; i < 1600; i++) {
      const x = rand() * WORLD_W;
      const y = rand() * WORLD_H;
      const r = 0.6 + rand() * 1.6;
      ctx.fillStyle = rand() > 0.5 ? "rgba(255,250,235,0.22)" : "rgba(130,104,68,0.10)";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle tactical map grid lines (very light brass/umber)
    ctx.strokeStyle = "rgba(128, 102, 65, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 100; x < WORLD_W; x += 100) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, WORLD_H); ctx.stroke();
    }
    for (let y = 100; y < WORLD_H; y += 100) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(WORLD_W, y); ctx.stroke();
    }

    // 2. Topographic Elevation Contours (sandstone ridges)
    level.contours.forEach((con) => {
      ctx.save();
      ctx.translate(con.x, con.y);
      ctx.rotate(con.rot || 0);

      // Sunlit terrace fill
      ctx.fillStyle = con.level >= 2 ? "rgba(246, 236, 210, 0.34)" : "rgba(235, 221, 188, 0.28)";
      ctx.beginPath();
      ctx.ellipse(0, 0, con.rx, con.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Shadow rim on SE side
      ctx.strokeStyle = "rgba(125, 92, 52, 0.42)";
      ctx.lineWidth = con.level >= 2 ? 1.8 : 1.3;
      ctx.stroke();

      // Inner dashed secondary contour
      ctx.strokeStyle = "rgba(148, 114, 70, 0.24)";
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.ellipse(0, 0, con.rx * 0.84, con.ry * 0.84, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    // 3. Dusty Ochre Roads
    level.roads.forEach((pts) => {
      if (pts.length < 2) return;
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // Verge shadow
      ctx.strokeStyle = "rgba(135, 108, 69, 0.28)";
      ctx.lineWidth = 34;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();

      // Road bed
      ctx.strokeStyle = "#cfb685";
      ctx.lineWidth = 26;
      ctx.stroke();

      // Center worn highlight
      ctx.strokeStyle = "rgba(235, 222, 192, 0.45)";
      ctx.lineWidth = 10;
      ctx.setLineDash([16, 12]);
      ctx.stroke();
      ctx.restore();
    });

    // 4. Olive Groves (cover pockets)
    level.groves.forEach((g) => {
      ctx.save();
      // Ground undergrowth wash
      const ug = ctx.createRadialGradient(g.x, g.y, g.r * 0.15, g.x, g.y, g.r);
      ug.addColorStop(0, "rgba(104, 126, 72, 0.34)");
      ug.addColorStop(0.75, "rgba(116, 136, 82, 0.18)");
      ug.addColorStop(1, "rgba(116, 136, 82, 0)");
      ctx.fillStyle = ug;
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r * 1.06, 0, Math.PI * 2);
      ctx.fill();

      // Subtle dashed green cover boundary
      ctx.strokeStyle = "rgba(34, 139, 72, 0.28)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Painterly clustered olive & cypress crowns
      const treeCount = Math.max(7, Math.floor(g.r * 0.22));
      for (let t = 0; t < treeCount; t++) {
        const ang = (t / treeCount) * Math.PI * 2 + rand() * 0.55;
        const rad = (0.18 + rand() * 0.65) * (g.r - 12);
        const tx = g.x + Math.cos(ang) * rad;
        const ty = g.y + Math.sin(ang) * rad;
        const tr = 9 + rand() * 8;

        // Soft directional sun shadow (SE)
        ctx.fillStyle = "rgba(64, 58, 38, 0.22)";
        ctx.beginPath();
        ctx.arc(tx + 4, ty + 5, tr, 0, Math.PI * 2);
        ctx.fill();

        // Deep olive foliage base
        ctx.fillStyle = t % 3 === 0 ? "#4e6338" : "#617845";
        ctx.beginPath();
        ctx.arc(tx, ty, tr, 0, Math.PI * 2);
        ctx.fill();

        // Sunlit NW crown highlight
        ctx.fillStyle = t % 3 === 0 ? "#708752" : "#869d63";
        ctx.beginPath();
        ctx.arc(tx - tr * 0.24, ty - tr * 0.24, tr * 0.62, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    // 5. Weathered Limestone Walls
    level.walls.forEach((w) => {
      ctx.save();
      // Drop shadow
      ctx.strokeStyle = "rgba(68, 56, 38, 0.36)";
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(w.x1 + 3, w.y1 + 4);
      ctx.lineTo(w.x2 + 3, w.y2 + 4);
      ctx.stroke();

      // Stone base
      ctx.strokeStyle = "#9c8f77";
      ctx.lineWidth = 8.5;
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1);
      ctx.lineTo(w.x2, w.y2);
      ctx.stroke();

      // Sunlit limestone capstone segments
      ctx.strokeStyle = "#ebe3d0";
      ctx.lineWidth = 5;
      ctx.setLineDash([12, 3]);
      ctx.beginPath();
      ctx.moveTo(w.x1, w.y1 - 0.8);
      ctx.lineTo(w.x2, w.y2 - 0.8);
      ctx.stroke();
      ctx.restore();
    });

    // 6. Terracotta-Roofed Villas & Compounds
    level.buildings.forEach((b) => {
      ctx.save();
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      ctx.translate(cx, cy);
      ctx.rotate(b.rot || 0);

      // Sunlit limestone courtyard apron for garrisonable buildings
      if (b.garrisonable) {
        ctx.fillStyle = "rgba(232, 222, 198, 0.65)";
        ctx.strokeStyle = "rgba(155, 134, 98, 0.55)";
        ctx.lineWidth = 1.5;
        ctx.fillRect(-b.w / 2 - 9, -b.h / 2 - 9, b.w + 18, b.h + 18);
        ctx.strokeRect(-b.w / 2 - 9, -b.h / 2 - 9, b.w + 18, b.h + 18);
      }

      // Directional building shadow
      ctx.fillStyle = "rgba(52, 42, 30, 0.34)";
      ctx.fillRect(-b.w / 2 + 7, -b.h / 2 + 8, b.w, b.h);

      // Walls trim
      ctx.fillStyle = "#e6dcc6";
      ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);

      // Pitched terracotta roof — upper sunlit slope
      ctx.fillStyle = "#cf6c47";
      ctx.fillRect(-b.w / 2 + 3, -b.h / 2 + 3, b.w - 6, (b.h - 6) * 0.5);

      // Lower shaded roof slope
      ctx.fillStyle = "#a94b2b";
      ctx.fillRect(-b.w / 2 + 3, 0, b.w - 6, (b.h - 6) * 0.5);

      // Subtle roof tile ribs
      ctx.strokeStyle = "rgba(72, 28, 16, 0.22)";
      ctx.lineWidth = 1;
      for (let rx = -b.w / 2 + 12; rx < b.w / 2 - 6; rx += 10) {
        ctx.beginPath();
        ctx.moveTo(rx, -b.h / 2 + 3);
        ctx.lineTo(rx, b.h / 2 - 3);
        ctx.stroke();
      }

      // Crisp roof ridge beam
      ctx.strokeStyle = "#f2c3a2";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-b.w / 2 + 4, 0);
      ctx.lineTo(b.w / 2 - 4, 0);
      ctx.stroke();

      // Outer border
      ctx.strokeStyle = "#5c3322";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);

      ctx.restore();
    });

    return c;
  }

  function drawObjectives(ctx, state, time) {
    state.objectives.forEach((obj) => {
      ctx.save();
      const pulse = 0.5 + 0.5 * Math.sin(time * 3.2);

      // Soft gold zone wash
      ctx.fillStyle = obj.captured
        ? "rgba(34, 197, 94, 0.16)"
        : obj.contested
          ? "rgba(239, 68, 68, 0.16)"
          : "rgba(234, 179, 8, 0.15)";
      ctx.beginPath();
      ctx.arc(obj.x, obj.y, obj.r, 0, Math.PI * 2);
      ctx.fill();

      // Crisp dashed outer ring
      ctx.strokeStyle = obj.captured ? "#22c55e" : "#eab308";
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(obj.x, obj.y, obj.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Capture progress arc
      if (obj.progress > 0.01) {
        ctx.strokeStyle = obj.captured ? "#4ade80" : "#facc15";
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.arc(obj.x, obj.y, obj.r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * obj.progress);
        ctx.stroke();
      }

      // Clean gold diamond emblem at center (no bulky text banners)
      ctx.translate(obj.x, obj.y);
      const s = 7 + pulse * 1.4;
      ctx.fillStyle = obj.captured ? "#22c55e" : "#facc15";
      ctx.strokeStyle = "#1a1d24";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s, 0);
      ctx.lineTo(0, s);
      ctx.lineTo(-s, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    });
  }

  function drawCone(ctx, ox, oy, ang, range, half, fill, stroke, lw) {
    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, range, ang - half, ang + half);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
    ctx.restore();
  }

  function drawArrowHead(ctx, x, y, ang, size, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(size, 0);
    ctx.lineTo(-size * 0.7, size * 0.62);
    ctx.lineTo(-size * 0.35, 0);
    ctx.lineTo(-size * 0.7, -size * 0.62);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawOrdersAndSectors(ctx, state, selectedSquadId, time, selectedIds) {
    state.squads.forEach((sq) => {
      if (sq.team !== "blue" || aliveCount(sq) === 0 || !sq.order) return;
      const isSel = selectedIds ? selectedIds.indexOf(sq.id) !== -1 : sq.id === selectedSquadId;
      const ord = sq.order;
      const alpha = isSel ? 1 : 0.62;

      // OVERWATCH: gold/blue vision cone over the watched lane
      if (ord.action === "overwatch") {
        const ox = sq.overwatchReady ? sq.x : ord.x;
        const oy = sq.overwatchReady ? sq.y : ord.y;
        const flash = sq.overwatchFlash > 0;
        drawCone(ctx, ox, oy, sq.overwatchAngle, 300, 0.9,
          flash ? "rgba(250, 204, 21, 0.42)" : sq.overwatchReady ? "rgba(234, 179, 8, 0.20)" : "rgba(59, 130, 246, 0.14)",
          flash ? "rgba(253, 224, 71, 0.95)" : "rgba(234, 179, 8, 0.75)", isSel ? 2.2 : 1.5);
        if (!sq.overwatchReady) {
          ctx.save();
          ctx.strokeStyle = "rgba(234, 179, 8, 0.7)";
          ctx.setLineDash([6, 5]);
          ctx.lineWidth = 1.8;
          ctx.beginPath(); ctx.moveTo(sq.x, sq.y); ctx.lineTo(ord.x, ord.y); ctx.stroke();
          ctx.restore();
        }
        if (flash) {
          const k = sq.overwatchFlash / 0.65;
          ctx.save();
          ctx.strokeStyle = "rgba(253, 224, 71, " + Math.min(1, k + 0.2) + ")";
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(ox, oy, 30 + (1 - k) * 40, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
        return;
      }

      // SUPPRESS: pulsing red-amber beam/cone toward the target
      if (ord.action === "suppress") {
        const tx = sq.suppressTargetX;
        const ty = sq.suppressTargetY;
        const pulse = 0.5 + 0.5 * Math.sin(time * 6);
        const ang = Math.atan2(ty - sq.y, tx - sq.x);
        const d = Math.hypot(tx - sq.x, ty - sq.y);
        ctx.save();
        ctx.globalAlpha = alpha;
        const g = ctx.createLinearGradient(sq.x, sq.y, tx, ty);
        g.addColorStop(0, "rgba(251, 146, 60, 0.10)");
        g.addColorStop(1, "rgba(239, 68, 68, " + (0.28 + pulse * 0.14) + ")");
        ctx.fillStyle = g;
        // cone widening toward target
        ctx.beginPath();
        ctx.moveTo(sq.x + Math.cos(ang + Math.PI / 2) * 6, sq.y + Math.sin(ang + Math.PI / 2) * 6);
        ctx.lineTo(tx + Math.cos(ang + Math.PI / 2) * 34, ty + Math.sin(ang + Math.PI / 2) * 34);
        ctx.arc(tx, ty, 34, ang + Math.PI / 2, ang - Math.PI / 2, true);
        ctx.lineTo(sq.x + Math.cos(ang - Math.PI / 2) * 6, sq.y + Math.sin(ang - Math.PI / 2) * 6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(251, 146, 60, " + (0.7 + pulse * 0.3) + ")";
        ctx.lineWidth = isSel ? 3 : 2.2;
        ctx.beginPath(); ctx.moveTo(sq.x, sq.y); ctx.lineTo(tx, ty); ctx.stroke();
        ctx.strokeStyle = "rgba(239, 68, 68, " + (0.65 + pulse * 0.3) + ")";
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(tx, ty, 40 + pulse * 4, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        return;
      }

      // ASSAULT: bold animated chevrons marching to the target
      if (ord.action === "assault") {
        const ang = Math.atan2(ord.y - sq.y, ord.x - sq.x);
        const d = Math.hypot(ord.x - sq.x, ord.y - sq.y);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = "rgba(147, 197, 253, 0.55)";
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(sq.x, sq.y); ctx.lineTo(ord.x, ord.y); ctx.stroke();
        const gap = 26;
        const off = (time * 40) % gap;
        ctx.strokeStyle = "#dbeafe";
        ctx.lineWidth = 3.4;
        ctx.lineCap = "round";
        for (let t = 22 + off; t < d - 8 && d > 30; t += gap) {
          const cx = sq.x + Math.cos(ang) * t;
          const cy = sq.y + Math.sin(ang) * t;
          ctx.beginPath();
          ctx.moveTo(cx - Math.cos(ang - 0.7) * 11, cy - Math.sin(ang - 0.7) * 11);
          ctx.lineTo(cx, cy);
          ctx.lineTo(cx - Math.cos(ang + 0.7) * 11, cy - Math.sin(ang + 0.7) * 11);
          ctx.stroke();
        }
        ctx.strokeStyle = "#93c5fd";
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(ord.x, ord.y, 30, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
        return;
      }

      // HOLD: green dashed route to the dig-in spot + shield marker
      if (ord.action === "hold") {
        ctx.save();
        ctx.globalAlpha = alpha;
        if (!ord.arrived) {
          ctx.strokeStyle = "#22c55e";
          ctx.lineWidth = isSel ? 2.6 : 1.8;
          ctx.setLineDash([7, 5]);
          ctx.beginPath(); ctx.moveTo(sq.x, sq.y); ctx.lineTo(ord.x, ord.y); ctx.stroke();
          ctx.setLineDash([]);
        }
        drawShield(ctx, ord.x, ord.y - (ord.arrived ? 40 : 0), 9, "#22c55e");
        ctx.restore();
        return;
      }

      // MOVE: crisp dashed blue route arrow + arrival waypoint ring
      {
        const ang = Math.atan2(ord.y - sq.y, ord.x - sq.x);
        ctx.save();
        ctx.globalAlpha = ord.arrived ? 0.35 : alpha;
        ctx.strokeStyle = "#3b82f6";
        ctx.lineWidth = isSel ? 3 : 2;
        ctx.setLineDash([9, 6]);
        ctx.lineDashOffset = -time * 22;
        ctx.beginPath(); ctx.moveTo(sq.x, sq.y); ctx.lineTo(ord.x, ord.y); ctx.stroke();
        ctx.setLineDash([]);
        if (!ord.arrived) drawArrowHead(ctx, ord.x - Math.cos(ang) * 12, ord.y - Math.sin(ang) * 12, ang, 9, "#60a5fa");
        ctx.beginPath(); ctx.arc(ord.x, ord.y, isSel ? 13 : 10, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = "#60a5fa";
        ctx.beginPath(); ctx.arc(ord.x, ord.y, 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    });
  }

  function drawShield(ctx, x, y, s, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-viewRot);
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.85, -s * 0.55);
    ctx.lineTo(s * 0.85, s * 0.15);
    ctx.quadraticCurveTo(s * 0.7, s * 0.85, 0, s * 1.15);
    ctx.quadraticCurveTo(-s * 0.7, s * 0.85, -s * 0.85, s * 0.15);
    ctx.lineTo(-s * 0.85, -s * 0.55);
    ctx.closePath();
    ctx.fillStyle = "rgba(20, 83, 45, 0.9)";
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  function drawSquads(ctx, state, selectedSquadId, time, view) {
    const selectedIds = (view && view.selectedIds) || (selectedSquadId ? [selectedSquadId] : []);
    const noneSelected = selectedIds.length === 0;
    state.squads.forEach((sq) => {
      const alive = aliveCount(sq);
      if (alive === 0) return;

      const isBlue = sq.team === "blue";
      const isSel = isBlue && selectedIds.indexOf(sq.id) !== -1;

      ctx.save();

      // Subtle tactical base ring
      const baseR = 26;
      if (isSel) {
        // RTS selection: bright blue pulsing ring + tactical corner brackets
        const pulse = 2 + Math.sin(time * 5) * 1.5;
        ctx.strokeStyle = "rgba(147, 197, 253, 0.35)";
        ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.arc(sq.x, sq.y, baseR + 5 + pulse * 0.4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = "#60a5fa";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(sq.x, sq.y, baseR + 5 + pulse * 0.4, 0, Math.PI * 2);
        ctx.stroke();
        upright(ctx, sq.x, sq.y, () => {
          const h = baseR + 13;
          const L = 10;
          ctx.strokeStyle = "#dbeafe";
          ctx.lineWidth = 2.6;
          ctx.lineCap = "round";
          [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
            ctx.beginPath();
            ctx.moveTo(sx * h, sy * h - sy * L);
            ctx.lineTo(sx * h, sy * h);
            ctx.lineTo(sx * h - sx * L, sy * h);
            ctx.stroke();
          });
        });
      } else if (isBlue && noneSelected && !state.result) {
        // Nothing selected yet: soft pulsing blue ready rings invite a tap on the map
        const k = 0.5 + 0.5 * Math.sin(time * 3.2);
        ctx.strokeStyle = "rgba(96, 165, 250, " + (0.35 + 0.45 * k).toFixed(3) + ")";
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(sq.x, sq.y, baseR + 6 + k * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Base ring fill & rim
      ctx.fillStyle = isBlue ? "rgba(37, 99, 235, 0.14)" : "rgba(220, 38, 38, 0.14)";
      ctx.strokeStyle = isBlue ? "rgba(37, 99, 235, 0.72)" : "rgba(220, 38, 38, 0.72)";
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(sq.x, sq.y, baseR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // HOLD: crisp green tactical shield arc on the facing side when dug in
      if (isBlue && sq.dugIn) {
        ctx.strokeStyle = "#16a34a";
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(sq.x, sq.y, baseR + 6, sq.facing - 0.95, sq.facing + 0.95);
        ctx.stroke();
        ctx.strokeStyle = "#bbf7d0";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(sq.x, sq.y, baseR + 6, sq.facing - 0.9, sq.facing + 0.9);
        ctx.stroke();
        const hx = sq.x + Math.cos(sq.facing) * (baseR + 17);
        const hy = sq.y + Math.sin(sq.facing) * (baseR + 17);
        drawShield(ctx, hx, hy, 6.5, "#4ade80");
      } else if (sq.dugIn || sq.coverVal >= 0.38) {
        ctx.strokeStyle = sq.dugIn ? "#22c55e" : "rgba(34, 197, 94, 0.72)";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(sq.x, sq.y, baseR + 1.5, sq.facing - 0.85, sq.facing + 0.85);
        ctx.stroke();
      }

      // Suppression fill ring (clear enemy suppression state)
      if (sq.suppression > 12) {
        const ratio = Math.min(1, sq.suppression / 100);
        ctx.strokeStyle = "rgba(30, 24, 18, 0.35)";
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(sq.x, sq.y, baseR - 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = sq.suppression >= 65 ? "#ef4444" : "#f59e0b";
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(sq.x, sq.y, baseR - 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.stroke();
      }

      // Individual painted-miniature soldiers
      for (let i = 0; i < sq.soldiers.length; i++) {
        const sol = sq.soldiers[i];
        if (!sol.alive) continue;

        ctx.save();
        ctx.translate(sol.x, sol.y);
        ctx.rotate(sq.facing);

        // Ground shadow
        ctx.fillStyle = "rgba(35, 28, 18, 0.32)";
        ctx.beginPath();
        ctx.ellipse(1.5, 2.2, 4.4, 3.6, 0, 0, Math.PI * 2);
        ctx.fill();

        // Rifle / LMG barrel
        const kick = sol.recoil * 2.2;
        ctx.strokeStyle = "#1f242c";
        ctx.lineWidth = sq.role === "mg" && i === 0 ? 2.6 : 1.7;
        ctx.beginPath();
        ctx.moveTo(1 - kick, 1.8);
        ctx.lineTo((sq.role === "mg" && i === 0 ? 10 : 7.8) - kick, 1.8);
        ctx.stroke();

        // Muzzle flash
        if (sol.recoil > 0.72) {
          ctx.fillStyle = "#fef08a";
          ctx.beginPath();
          ctx.arc(9.5, 1.8, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }

        // Shoulders / uniform
        ctx.fillStyle = isBlue ? "#1d4ed8" : "#991b1b";
        ctx.beginPath();
        ctx.ellipse(-0.5, 0, 3.4, 4.5, 0, 0, Math.PI * 2);
        ctx.fill();

        // Helmet
        ctx.fillStyle = isBlue ? "#3b82f6" : "#dc2626";
        ctx.strokeStyle = "#14181f";
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.arc(0.4, 0, 3.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Sunlit helmet highlight dot
        ctx.fillStyle = "rgba(255,255,255,0.55)";
        ctx.beginPath();
        ctx.arc(-0.4, -0.9, 1.0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      // Tiny clean squad number pip (1/2/3) on friendly rim, or MG diamond on red MG
      if (!isBlue && sq.suppression >= 65) {
        pill(ctx, sq.x, sq.y - baseR - 14, "PINNED", "#b91c1c", "#ffffff");
      }

      if (isBlue) {
        ctx.save();
        ctx.translate(sq.x, sq.y + baseR + 1);
        ctx.rotate(-viewRot);
        ctx.translate(-(sq.x), -(sq.y + baseR + 1));
        ctx.fillStyle = isSel ? "#2563eb" : "#171c24";
        ctx.strokeStyle = "#93c5fd";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(sq.x, sq.y + baseR + 1, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "#ffffff";
        ctx.font = "800 10px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(sq.index + 1), sq.x, sq.y + baseR + 1.5);
        ctx.restore();
        if (isSel) {
          // Minimal strength bar right under the ring / number pip (no text)
          upright(ctx, sq.x, sq.y, () => {
            const bw = 34, bh = 4.5;
            const by = baseR + 14;
            const frac = Math.max(0, Math.min(1, alive / sq.maxSoldiers));
            ctx.fillStyle = "rgba(15, 23, 42, 0.75)";
            roundRect(ctx, -bw / 2 - 1, by - 1, bw + 2, bh + 2, 3);
            ctx.fill();
            ctx.fillStyle = frac > 0.5 ? "#22c55e" : frac > 0.25 ? "#eab308" : "#ef4444";
            if (frac > 0) {
              roundRect(ctx, -bw / 2, by, Math.max(2, bw * frac), bh, 2.2);
              ctx.fill();
            }
          });
        }
      } else if (sq.role === "mg") {
        ctx.fillStyle = "#7f1d1d";
        ctx.strokeStyle = "#fca5a5";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sq.x, sq.y - baseR - 1, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.font = "800 8px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("MG", sq.x, sq.y - baseR - 0.5);
      }

      ctx.restore();
    });
  }

  function drawVFX(ctx, state) {
    // Dust & impact puffs
    for (let i = 0; i < state.puffs.length; i++) {
      const p = state.puffs[i];
      const t = p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = t * 0.78;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (1.4 - t * 0.4), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Tracers
    for (let i = 0; i < state.tracers.length; i++) {
      const tr = state.tracers[i];
      const t = tr.life / tr.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.4);
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = tr.width;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(tr.x1 + (tr.x2 - tr.x1) * (1 - t) * 0.45, tr.y1 + (tr.y2 - tr.y1) * (1 - t) * 0.45);
      ctx.lineTo(tr.x2, tr.y2);
      ctx.stroke();
      ctx.restore();
    }

    // Brief tactical callouts (AMBUSH!, PINNED, BREACH!)
    for (let i = 0; i < state.callouts.length; i++) {
      const c = state.callouts[i];
      const t = c.life / c.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.min(1, t * 1.5);
      ctx.font = "800 11px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(18, 22, 28, 0.9)";
      upright(ctx, c.x, c.y, () => {
        ctx.font = "800 12px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(18, 22, 28, 0.9)";
        ctx.strokeText(c.text, 0, 0);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, 0, 0);
      });
      ctx.restore();
    }
  }

  function drawTargetHints(ctx, state, view, time) {
    if (!view || !view.showTargets || state.result) return;
    const pulse = 0.5 + 0.5 * Math.sin(time * 4.2);
    const act = view.action;
    ctx.save();
    if (act === "move" || act === "hold" || act === "overwatch") {
      (view.coverSpots || []).forEach((c) => {
        ctx.fillStyle = "rgba(34, 197, 94, " + (0.08 + pulse * 0.08) + ")";
        ctx.beginPath(); ctx.arc(c.x, c.y, 22, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(74, 222, 128, " + (0.45 + pulse * 0.4) + ")";
        ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(c.x, c.y, 22 + pulse * 3, 0, Math.PI * 2); ctx.stroke();
      });
    } else if (act === "suppress" || act === "assault") {
      state.squads.forEach((e) => {
        if (e.team !== "red" || aliveCount(e) === 0) return;
        if (e.aiDelay > state.elapsed) return;
        const fortified = e.inBuilding || e.role === "garrison";
        const col = fortified ? "250, 204, 21" : "248, 113, 113";
        ctx.fillStyle = "rgba(" + col + ", " + (0.08 + pulse * 0.08) + ")";
        ctx.beginPath(); ctx.arc(e.x, e.y, 36, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(" + col + ", " + (0.55 + pulse * 0.4) + ")";
        ctx.lineWidth = 2.6;
        ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.arc(e.x, e.y, 36 + pulse * 4, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
      });
    }
    ctx.restore();
  }

  function drawPreview(ctx, state, view, time) {
    const pv = view && view.preview;
    if (!pv) return;
    const sq = state.squads.find((s) => s.id === pv.squadId);
    if (!sq) return;
    const ang = Math.atan2(pv.y - sq.y, pv.x - sq.x);
    ctx.save();
    if (pv.action === "overwatch") {
      drawCone(ctx, pv.x, pv.y, pv.watchAngle, 300, 0.9, "rgba(234, 179, 8, 0.22)", "rgba(250, 204, 21, 0.9)", 2);
      ctx.strokeStyle = "rgba(250, 204, 21, 0.8)";
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sq.x, sq.y); ctx.lineTo(pv.x, pv.y); ctx.stroke();
    } else if (pv.action === "suppress") {
      ctx.strokeStyle = "rgba(251, 146, 60, 0.95)";
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(sq.x, sq.y); ctx.lineTo(pv.x, pv.y); ctx.stroke();
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(pv.x, pv.y, 40, 0, Math.PI * 2); ctx.stroke();
    } else if (pv.action === "assault") {
      ctx.strokeStyle = "rgba(219, 234, 254, 0.95)";
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 7]);
      ctx.beginPath(); ctx.moveTo(sq.x, sq.y); ctx.lineTo(pv.x, pv.y); ctx.stroke();
      ctx.setLineDash([]);
      drawArrowHead(ctx, pv.x, pv.y, ang, 13, "#dbeafe");
    } else {
      const col = pv.action === "hold" ? "#22c55e" : "#3b82f6";
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.setLineDash([9, 6]);
      ctx.beginPath(); ctx.moveTo(sq.x, sq.y); ctx.lineTo(pv.x, pv.y); ctx.stroke();
      ctx.setLineDash([]);
      if (pv.action === "hold") drawShield(ctx, pv.x, pv.y, 10, "#4ade80");
      else {
        drawArrowHead(ctx, pv.x, pv.y, ang, 11, "#60a5fa");
        ctx.beginPath(); ctx.arc(pv.x, pv.y, 14, 0, Math.PI * 2); ctx.stroke();
      }
    }
    if (pv.snapped) {
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.arc(pv.x, pv.y, 48, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  }

  function drawHintCues(ctx, view, time) {
    const h = view && view.hint;
    if (!h || time > h.until) return;
    const left = h.until - time;
    const fade = Math.min(1, left / 0.6);
    const pulse = 0.5 + 0.5 * Math.sin(time * 7);
    const colors = { red: "239, 68, 68", blue: "59, 130, 246", green: "34, 197, 94", gold: "234, 179, 8" };
    h.cues.forEach((c) => {
      const col = colors[c.color] || colors.gold;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.fillStyle = "rgba(" + col + ", " + (0.12 + pulse * 0.1) + ")";
      ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(" + col + ", 0.95)";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(c.x, c.y, c.r + pulse * 6, 0, Math.PI * 2); ctx.stroke();
      // numbered step badge
      const bx = c.x;
      const by = c.y - c.r - 12;
      upright(ctx, bx, by, () => {
        ctx.fillStyle = "rgb(" + col + ")";
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = c.color === "gold" ? "#111827" : "#ffffff";
        ctx.font = "900 13px -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(c.step), 0, 0.5);
      });
      ctx.restore();
    });
  }

  function renderBattle(ctx, canvasW, canvasH, camera, state, selectedSquadId, nowSec, view) {
    if (!staticCanvas || cachedLevelId !== state.level.id) {
      staticCanvas = buildStaticTerrain(state.level);
      cachedLevelId = state.level.id;
    }
    viewRot = camera.rot || 0;

    ctx.save();
    ctx.fillStyle = "#bda980";
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Apply camera transform (supports portrait rotation)
    ctx.translate(canvasW / 2 + (camera.panX || 0), canvasH / 2 + (camera.panY || 0));
    ctx.rotate(viewRot);
    ctx.scale(camera.scale, camera.scale);
    ctx.translate(-WORLD_W / 2, -WORLD_H / 2);

    // Subtle tabletop drop shadow around map board
    ctx.fillStyle = "rgba(24, 20, 14, 0.25)";
    ctx.fillRect(6, 6, WORLD_W, WORLD_H);

    // Static sunlit Mediterranean terrain
    ctx.drawImage(staticCanvas, 0, 0);

    // Map border frame
    ctx.strokeStyle = "rgba(110, 86, 52, 0.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(0, 0, WORLD_W, WORLD_H);

    // Dynamic tactical layers
    drawObjectives(ctx, state, nowSec);
    drawTargetHints(ctx, state, view, nowSec);
    drawOrdersAndSectors(ctx, state, selectedSquadId, nowSec, view && view.selectedIds);
    drawSquads(ctx, state, selectedSquadId, nowSec, view);
    drawPreview(ctx, state, view, nowSec);
    drawHintCues(ctx, view, nowSec);
    drawVFX(ctx, state);

    ctx.restore();

    // RTS selection box (screen space)
    const box = view && view.box;
    if (box) {
      ctx.save();
      const x = Math.min(box.x0, box.x1), y = Math.min(box.y0, box.y1);
      const w = Math.abs(box.x1 - box.x0), h = Math.abs(box.y1 - box.y0);
      ctx.fillStyle = "rgba(59, 130, 246, 0.16)";
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = "rgba(147, 197, 253, 0.95)";
      ctx.lineWidth = 1.8;
      ctx.setLineDash([7, 4]);
      ctx.strokeRect(x + 0.5, y + 0.5, w, h);
      ctx.restore();
    }
  }

  global.CL3_RENDER = { renderBattle };
})(window);
