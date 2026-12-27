(function (global) {
  "use strict";

  const { WORLD_W, WORLD_H } = global.CL3_LEVELS;
  const { aliveCount } = global.CL3_SIM;

  let staticCanvas = null;
  let cachedLevelId = -1;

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

  function drawOrdersAndSectors(ctx, state, selectedSquadId, time) {
    state.squads.forEach((sq) => {
      if (sq.team !== "blue" || aliveCount(sq) === 0) return;
      const isSel = sq.id === selectedSquadId;

      // Overwatch sight cone
      if (sq.action === "overwatch" && (sq.overwatchReady || sq.order)) {
        const ox = sq.overwatchReady ? sq.x : sq.order.x;
        const oy = sq.overwatchReady ? sq.y : sq.order.y;
        const ang = sq.overwatchAngle;
        const range = 290;
        const half = 0.88;

        ctx.save();
        const flashAlpha = sq.overwatchFlash > 0 ? 0.28 : sq.overwatchReady ? 0.14 : 0.07;
        ctx.fillStyle = sq.overwatchFlash > 0
          ? "rgba(250, 204, 21, " + flashAlpha + ")"
          : "rgba(59, 130, 246, " + flashAlpha + ")";
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.arc(ox, oy, range, ang - half, ang + half);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = sq.overwatchFlash > 0 ? "rgba(250,204,21,0.85)" : "rgba(234,179,8,0.48)";
        ctx.lineWidth = isSel ? 1.8 : 1.2;
        ctx.setLineDash([7, 5]);
        ctx.stroke();
        ctx.restore();
      }

      // Suppress lane & target zone
      if (sq.action === "suppress" && sq.order) {
        ctx.save();
        const tx = sq.suppressTargetX;
        const ty = sq.suppressTargetY;
        const pulse = 0.5 + 0.5 * Math.sin(time * 7);

        ctx.fillStyle = "rgba(239, 68, 68, " + (0.12 + pulse * 0.08) + ")";
        ctx.beginPath();
        ctx.arc(tx, ty, 44, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = "rgba(239, 68, 68, 0.78)";
        ctx.lineWidth = isSel ? 2.2 : 1.5;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(tx, ty, 44, 0, Math.PI * 2);
        ctx.stroke();

        // Suppression vector line
        ctx.strokeStyle = "rgba(248, 113, 113, 0.65)";
        ctx.lineWidth = isSel ? 2.2 : 1.5;
        ctx.beginPath();
        ctx.moveTo(sq.x, sq.y);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.restore();
        return;
      }

      // Standard movement / hold / assault order line
      if (sq.order && !sq.order.arrived) {
        const ord = sq.order;
        ctx.save();
        const col = ord.action === "hold"
          ? "#22c55e"
          : ord.action === "overwatch"
            ? "#eab308"
            : ord.action === "assault"
              ? "#60a5fa"
              : "#3b82f6";

        ctx.strokeStyle = col;
        ctx.globalAlpha = isSel ? 0.92 : 0.52;
        ctx.lineWidth = isSel ? 2.6 : 1.8;
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = -time * 22;
        ctx.beginPath();
        ctx.moveTo(sq.x, sq.y);
        ctx.lineTo(ord.x, ord.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Target ring at destination
        ctx.beginPath();
        ctx.arc(ord.x, ord.y, isSel ? 12 : 9, 0, Math.PI * 2);
        ctx.stroke();

        // Small center dot
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(ord.x, ord.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    });
  }

  function drawSquads(ctx, state, selectedSquadId, time) {
    state.squads.forEach((sq) => {
      const alive = aliveCount(sq);
      if (alive === 0) return;

      const isBlue = sq.team === "blue";
      const isSel = isBlue && sq.id === selectedSquadId;

      ctx.save();

      // Subtle tactical base ring
      const baseR = 26;
      if (isSel) {
        const pulse = 2 + Math.sin(time * 5) * 1.5;
        ctx.strokeStyle = "rgba(96, 165, 250, 0.95)";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(sq.x, sq.y, baseR + 4 + pulse * 0.4, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Base ring fill & rim
      ctx.fillStyle = isBlue ? "rgba(37, 99, 235, 0.14)" : "rgba(220, 38, 38, 0.14)";
      ctx.strokeStyle = isBlue ? "rgba(37, 99, 235, 0.72)" : "rgba(220, 38, 38, 0.72)";
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.arc(sq.x, sq.y, baseR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Green cover/hold arc glint when in cover or dug in
      if (sq.dugIn || sq.coverVal >= 0.38) {
        ctx.strokeStyle = sq.dugIn ? "#22c55e" : "rgba(34, 197, 94, 0.72)";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(sq.x, sq.y, baseR + 1.5, sq.facing - 0.85, sq.facing + 0.85);
        ctx.stroke();
      }

      // Red suppression ring when suppressed/pinned
      if (sq.suppression > 12) {
        const ratio = Math.min(1, sq.suppression / 100);
        ctx.strokeStyle = sq.suppression >= 70 ? "#ef4444" : "#f59e0b";
        ctx.lineWidth = 3;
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
      if (isBlue) {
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
      ctx.strokeText(c.text, c.x, c.y);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }
  }

  function renderBattle(ctx, canvasW, canvasH, camera, state, selectedSquadId, nowSec) {
    if (!staticCanvas || cachedLevelId !== state.level.id) {
      staticCanvas = buildStaticTerrain(state.level);
      cachedLevelId = state.level.id;
    }

    ctx.save();
    ctx.fillStyle = "#bda980";
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Apply camera transform
    ctx.translate(camera.tx, camera.ty);
    ctx.scale(camera.scale, camera.scale);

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
    drawOrdersAndSectors(ctx, state, selectedSquadId, nowSec);
    drawSquads(ctx, state, selectedSquadId, nowSec);
    drawVFX(ctx, state);

    ctx.restore();
  }

  global.CL3_RENDER = { renderBattle };
})(window);
