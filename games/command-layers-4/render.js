(function (global) {
  "use strict";

  const { WORLD_W, WORLD_H } = global.CL4Sim;

  class SciFiRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.view = {
        width: 1000,
        height: 620,
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        rotated: false
      };
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = Math.min(global.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(rect.width));
      const h = Math.max(1, Math.floor(rect.height));
      if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
        this.canvas.width = Math.floor(w * dpr);
        this.canvas.height = Math.floor(h * dpr);
      }
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Rotate battlefield 90 deg on portrait screens so it fills the phone screen!
      const rotated = h > w * 1.15;
      const effW = rotated ? WORLD_H : WORLD_W;
      const effH = rotated ? WORLD_W : WORLD_H;
      let scale = Math.min(w / effW, h / effH);
      let offsetY = null;
      // Short portrait phones (e.g. 360x640): keep ALPHA-1 above the bottom-right Captain panel.
      // Player starts at low world-x, which sits at the bottom of the rotated map.
      if (rotated && h < 600) {
        const reserve = 100;
        const usableH = Math.max(220, h - reserve);
        scale = Math.min(w / effW, usableH / effH);
        offsetY = 0;
      }
      const drawW = effW * scale;
      const drawH = effH * scale;
      if (offsetY == null) offsetY = (h - drawH) * 0.5;

      this.view = {
        width: w,
        height: h,
        scale,
        offsetX: (w - drawW) * 0.5,
        offsetY,
        rotated,
        drawW,
        drawH
      };
    }

    // Screen CSS coords -> World coords
    screenToWorld(sx, sy) {
      const v = this.view;
      const lx = (sx - v.offsetX) / v.scale;
      const ly = (sy - v.offsetY) / v.scale;
      if (!v.rotated) {
        return { x: lx, y: ly };
      }
      // Rotated -90 deg CCW: Player (west, x=0) at BOTTOM advancing UP toward Bunker (east, x=1000) at TOP!
      // Under translate(offsetX, offsetY + drawH) + rotate(-PI/2):
      // screenLocalX = wy, screenLocalY = WORLD_W - wx
      return {
        x: WORLD_W - ly,
        y: lx
      };
    }

    // World coords -> Screen CSS coords (used for overlays & testing)
    worldToScreen(wx, wy) {
      const v = this.view;
      if (!v.rotated) {
        return {
          x: v.offsetX + wx * v.scale,
          y: v.offsetY + wy * v.scale
        };
      }
      const lx = wy;
      const ly = WORLD_W - wx;
      return {
        x: v.offsetX + lx * v.scale,
        y: v.offsetY + ly * v.scale
      };
    }

    render(sim, director, dragState) {
      this.resize();
      const ctx = this.ctx;
      const v = this.view;

      // Deep space/slate letterbox fill
      ctx.fillStyle = "#12161f";
      ctx.fillRect(0, 0, v.width, v.height);

      ctx.save();
      ctx.beginPath();
      ctx.rect(v.offsetX, v.offsetY, v.drawW, v.drawH);
      ctx.clip();

      if (v.rotated) {
        ctx.translate(v.offsetX, v.offsetY + v.drawH);
        ctx.scale(v.scale, v.scale);
        ctx.rotate(-Math.PI / 2);
      } else {
        ctx.translate(v.offsetX, v.offsetY);
        ctx.scale(v.scale, v.scale);
      }

      this.drawTerrain(ctx, sim);
      this.drawFeatures(ctx, sim.map, sim.time);
      this.drawObjectiveBeacon(ctx, director.beacon, sim.time);
      this.drawActionVisualsUnder(ctx, sim);
      this.drawSquads(ctx, sim);
      this.drawProjectilesAndGrenades(ctx, sim);
      this.drawSmokes(ctx, sim);
      this.drawExplosions(ctx, sim);
      this.drawDragPreview(ctx, sim, dragState);
      this.drawCallouts(ctx, sim);

      ctx.restore();
    }

    // r9: Fog of War shroud removed — the whole battlefield stays bright and visible.

    drawTerrain(ctx, sim) {
      // Base slate-basalt & Martian rust-sand gradient
      const bg = ctx.createLinearGradient(0, 0, WORLD_W, WORLD_H);
      bg.addColorStop(0, "#1d222b");
      bg.addColorStop(0.45, "#272327");
      bg.addColorStop(0.75, "#332726");
      bg.addColorStop(1, "#2a1f22");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);

      // Subtle oxidized canyon plateau patches
      ctx.fillStyle = "rgba(86, 56, 46, 0.28)";
      ctx.beginPath();
      ctx.ellipse(260, 140, 210, 110, -0.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(96, 62, 50, 0.24)";
      ctx.beginPath();
      ctx.ellipse(760, 440, 230, 130, 0.12, 0, Math.PI * 2);
      ctx.fill();

      // Subtle elevation contour lines
      ctx.strokeStyle = "rgba(125, 165, 195, 0.08)";
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(180 + i * 220, 310 + (i % 2 ? 70 : -60), 170 + i * 25, 110 + i * 18, 0.2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Faint sci-fi tactical grid
      ctx.strokeStyle = "rgba(56, 189, 248, 0.055)";
      ctx.lineWidth = 1;
      for (let x = 50; x < WORLD_W; x += 50) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, WORLD_H);
        ctx.stroke();
      }
      for (let y = 50; y < WORLD_H; y += 50) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(WORLD_W, y);
        ctx.stroke();
      }

      // Steel Landing-Pad Causeway (West -> East)
      ctx.fillStyle = "rgba(38, 47, 61, 0.62)";
      ctx.fillRect(0, 268, WORLD_W - 140, 68);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
      ctx.lineWidth = 2;
      ctx.strokeRect(0, 268, WORLD_W - 140, 68);

      // Causeway dashed center lane & south approach road
      ctx.strokeStyle = "rgba(245, 158, 11, 0.22)";
      ctx.setLineDash([16, 18]);
      ctx.beginPath();
      ctx.moveTo(20, 302);
      ctx.lineTo(790, 302);
      ctx.stroke();

      // South approach flank road
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(42, 48, 58, 0.45)";
      ctx.beginPath();
      ctx.moveTo(250, 495);
      ctx.lineTo(770, 495);
      ctx.lineTo(770, 445);
      ctx.lineTo(250, 445);
      ctx.closePath();
      ctx.fill();

      // West Drop-Pad markings
      ctx.strokeStyle = "rgba(56, 189, 248, 0.25)";
      ctx.lineWidth = 2;
      ctx.strokeRect(56, 224, 108, 156);
      ctx.fillStyle = "rgba(56, 189, 248, 0.08)";
      ctx.fillRect(56, 224, 108, 156);

      // Craters
      for (const c of sim.map.craters) {
        ctx.fillStyle = "rgba(12, 14, 18, 0.36)";
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(115, 92, 82, 0.28)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r + 2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    drawFeatures(ctx, map, time) {
      // Alien sage-moss crystal groves (stealth & recon cover)
      for (const g of map.groves) {
        const grd = ctx.createRadialGradient(g.x, g.y, 10, g.x, g.y, g.r);
        grd.addColorStop(0, "rgba(38, 106, 94, 0.46)");
        grd.addColorStop(0.7, "rgba(28, 72, 68, 0.32)");
        grd.addColorStop(1, "rgba(20, 50, 52, 0)");
        ctx.fillStyle = grd;
        ctx.beginPath();
        ctx.arc(g.x, g.y, g.r, 0, Math.PI * 2);
        ctx.fill();

        // Bioluminescent crystal/moss pods inside grove
        for (let i = 0; i < 6; i++) {
          const ang = i * 1.05 + 0.3;
          const rr = (i % 2 === 0 ? 0.48 : 0.72) * g.r;
          const px = g.x + Math.cos(ang) * rr;
          const py = g.y + Math.sin(ang) * rr;
          ctx.fillStyle = i % 2 === 0 ? "#245953" : "#1d4547";
          ctx.beginPath();
          ctx.arc(px, py, 12 + (i % 3) * 3, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(52, 211, 153, 0.38)";
          ctx.lineWidth = 1.4;
          ctx.stroke();
          // Tiny crystal glint
          ctx.fillStyle = "rgba(110, 231, 183, 0.7)";
          ctx.beginPath();
          ctx.arc(px - 2, py - 2, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Composite-alloy blast walls
      for (const w of map.walls) {
        const x = w.x - w.w / 2;
        const y = w.y - w.h / 2;
        // Ground shadow
        ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
        ctx.fillRect(x + 4, y + 5, w.w, w.h);

        // Alloy body
        ctx.fillStyle = "#475569";
        ctx.fillRect(x, y, w.w, w.h);
        ctx.strokeStyle = "#94a3b8";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(x, y, w.w, w.h);

        // Subtle cyan light strip along wall
        ctx.fillStyle = "rgba(56, 189, 248, 0.65)";
        if (w.h > w.w) {
          ctx.fillRect(x + w.w / 2 - 1.5, y + 10, 3, w.h - 20);
        } else {
          ctx.fillRect(x + 10, y + w.h / 2 - 1.5, w.w - 20, 3);
        }
      }

      // Fortified OpFor Comm-Bunker (East)
      const b = map.bunker;
      const bx = b.x - b.w / 2;
      const by = b.y - b.h / 2;
      ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
      ctx.fillRect(bx + 6, by + 7, b.w, b.h);

      // Armored octagonal roof
      ctx.fillStyle = "#333a47";
      ctx.strokeStyle = "#7c8ba1";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      const cut = 16;
      ctx.moveTo(bx + cut, by);
      ctx.lineTo(bx + b.w - cut, by);
      ctx.lineTo(bx + b.w, by + cut);
      ctx.lineTo(bx + b.w, by + b.h - cut);
      ctx.lineTo(bx + b.w - cut, by + b.h);
      ctx.lineTo(bx + cut, by + b.h);
      ctx.lineTo(bx, by + b.h - cut);
      ctx.lineTo(bx, by + cut);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Roof vents & pulsing crimson comm beacon
      ctx.fillStyle = "#1e2430";
      ctx.fillRect(bx + 18, by + 22, b.w - 36, 18);
      ctx.fillRect(bx + 18, by + b.h - 40, b.w - 36, 18);

      const pulse = 0.55 + 0.45 * Math.sin(time * 4.5);
      ctx.fillStyle = "rgba(239, 68, 68, " + pulse.toFixed(2) + ")";
      ctx.beginPath();
      ctx.arc(b.x, b.y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fca5a5";
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    drawObjectiveBeacon(ctx, beacon, time) {
      if (!beacon) return;
      const pulse = 1 + 0.1 * Math.sin(time * 5.2);
      ctx.save();
      ctx.strokeStyle = "rgba(251, 191, 36, 0.9)";
      ctx.fillStyle = "rgba(245, 158, 11, 0.14)";
      ctx.lineWidth = 2.4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(beacon.x, beacon.y, beacon.r * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);

      // Inner gold diamond marker
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.moveTo(beacon.x, beacon.y - 7);
      ctx.lineTo(beacon.x + 7, beacon.y);
      ctx.lineTo(beacon.x, beacon.y + 7);
      ctx.lineTo(beacon.x - 7, beacon.y);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    drawActionVisualsUnder(ctx, sim) {
      for (const sq of sim.squads) {
        if (!sq.alive) continue;
        // r9: enemies are always drawn (no Fog of War).

        // Movement path line for player/ally
        if (sq.faction !== "enemy" && global.CL4Sim.dist(sq.x, sq.y, sq.tx, sq.ty) > 10) {
          ctx.save();
          ctx.strokeStyle =
            sq.faction === "ally" ? "rgba(134, 179, 107, 0.6)" :
            sq.action === "fallback" ? "rgba(96, 165, 250, 0.7)" :
            sq.action === "assault" ? "rgba(239, 68, 68, 0.78)" :
            sq.action === "recon" ? "rgba(52, 211, 153, 0.75)" :
            "rgba(56, 189, 248, 0.65)";
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 6]);
          ctx.beginPath();
          ctx.moveTo(sq.x, sq.y);
          ctx.lineTo(sq.tx, sq.ty);
          ctx.stroke();
          ctx.restore();
        }

        // Recon visor scanner pulse ring (muted so the board stays clean)
        if (sq.action === "recon" && sq.scanPulse > 0) {
          ctx.save();
          const r = 32 + sq.scanPulse * 150;
          ctx.strokeStyle = "rgba(52, 211, 153, " + ((1 - sq.scanPulse) * 0.32).toFixed(2) + ")";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(sq.x, sq.y, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Holographic Overwatch scanner cone!
        if (sq.action === "overwatch") {
          ctx.save();
          const flash = sq.overwatchFlash;
          ctx.fillStyle = flash > 0.1
            ? "rgba(251, 191, 36, " + (0.24 + flash * 0.18).toFixed(2) + ")"
            : "rgba(56, 189, 248, 0.13)";
          ctx.strokeStyle = flash > 0.1 ? "#fbbf24" : "rgba(251, 191, 36, 0.75)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(sq.x, sq.y);
          ctx.arc(sq.x, sq.y, sq.coneRange, sq.coneAngle - sq.coneHalfAngle, sq.coneAngle + sq.coneHalfAngle);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Pulsing Suppress beam!
        if (sq.action === "suppress" && sq.targetSquadId) {
          const tgt = sim.getSquad(sq.targetSquadId);
          const beamRange = sim.weaponRange(sq);
          const tgtVisible = tgt && sim.isSquadShownToPlayer(tgt);
          const shooterVisible = sim.isSquadShownToPlayer(sq);
          if (tgt && tgt.alive && tgtVisible && shooterVisible &&
              global.CL4Sim.dist(sq.x, sq.y, tgt.x, tgt.y) <= beamRange &&
              !sim.isLineBlockedBySmoke(sq.x, sq.y, tgt.x, tgt.y)) {
            ctx.save();
            ctx.strokeStyle = sq.faction === "enemy" ? "rgba(248, 113, 113, 0.52)" : "rgba(251, 146, 60, 0.58)";
            ctx.lineWidth = 5;
            ctx.setLineDash([12, 8]);
            ctx.beginPath();
            ctx.moveTo(sq.x, sq.y);
            ctx.lineTo(tgt.x, tgt.y);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }

    drawSquads(ctx, sim) {
      for (const sq of sim.squads) {
        if (!sq.alive) continue;
        // r9: every alive squad is drawn, including concealed enemy scouts.

        const isAlly = sq.faction === "ally";
        // Only the player's own squad can show the blue selection ring + brackets.
        const isSelected = sq.id === sim.selectedSquadId && sq.faction === "player";
        const isFriendly = sq.faction !== "enemy";

        // Selection ring + Empire-at-War corner brackets
        if (isSelected) {
          const pulse = 1 + 0.06 * Math.sin(sim.time * 6);
          const r = 34 * pulse;
          ctx.save();
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(sq.x, sq.y, r, 0, Math.PI * 2);
          ctx.stroke();

          // 4 crisp corner brackets
          const b = 36;
          const arm = 9;
          ctx.strokeStyle = "#bae6fd";
          ctx.lineWidth = 2.2;
          [
            [-1, -1], [1, -1], [1, 1], [-1, 1]
          ].forEach(([dx, dy]) => {
            ctx.beginPath();
            ctx.moveTo(sq.x + dx * b, sq.y + dy * (b - arm));
            ctx.lineTo(sq.x + dx * b, sq.y + dy * b);
            ctx.lineTo(sq.x + dx * (b - arm), sq.y + dy * b);
            ctx.stroke();
          });
          ctx.restore();
        }

        // AI-controlled allied squads: subtle dashed muted-green ring (non-selectable, no blue)
        if (isAlly) {
          ctx.save();
          ctx.strokeStyle = "rgba(134, 179, 107, 0.7)";
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 5]);
          ctx.beginPath();
          ctx.arc(sq.x, sq.y, 31, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Stealth shimmer aura for hidden Ambush squad
        if (sq.hidden && isFriendly) {
          ctx.save();
          ctx.strokeStyle = "rgba(16, 185, 129, 0.72)";
          ctx.fillStyle = "rgba(16, 185, 129, 0.14)";
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(sq.x, sq.y, 30, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Subtle concealed ring while a squad sneaks on Recon or into an Ambush spot
        const sneakingToAmbush = sq.action === "ambush" && !sq.hidden &&
          global.CL4Sim.dist(sq.x, sq.y, sq.tx, sq.ty) > 5;
        if (sq.action === "recon" || sneakingToAmbush) {
          ctx.save();
          ctx.strokeStyle = "rgba(52, 211, 153, 0.5)";
          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 5]);
          ctx.beginPath();
          ctx.arc(sq.x, sq.y, 30, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Thin gold ring marks an enemy revealed by Recon (SPOTTED!) while the mark lasts
        if (sq.faction === "enemy" && sq.spottedTimer > 0) {
          ctx.save();
          ctx.strokeStyle = "rgba(52, 211, 153, " + Math.min(0.7, 0.25 + sq.spottedTimer / 20).toFixed(2) + ")";
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(sq.x, sq.y, 27, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Hold green cover shield ring
        if (sq.action === "hold" && sq.inCover && isFriendly) {
          ctx.save();
          ctx.strokeStyle = "rgba(52, 211, 153, 0.65)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sq.x, sq.y, 28, sq.facing - 1.0, sq.facing + 1.0);
          ctx.stroke();
          ctx.restore();
        }

        // Draw individual armored sci-fi troopers!
        for (const s of sq.soldiers) {
          if (!s.alive) continue;
          ctx.save();
          const bob = (s.stance === "walk" || s.stance === "sprint" || s.stance === "sneak")
            ? Math.sin(s.bobPhase) * 1.8 : 0;
          ctx.translate(s.x, s.y + bob);
          ctx.rotate(s.facing);

          if (sq.hidden && isFriendly) {
            ctx.globalAlpha = 0.48;
          }

          const radius = s.stance === "crouch" || s.stance === "sneak" ? 5.2 : 6.0;

          // r9 posture cue: crouched, dimmed, dashed outline while hiding or sneaking.
          const sneakingNow = sq.action === "recon" ||
            (sq.action === "ambush" && global.CL4Sim.dist(sq.x, sq.y, sq.tx, sq.ty) > 5);
          const hidingNow = !sneakingNow && ((sq.hidden && !sq.revealed) || sq.action === "recon");
          if (hidingNow && !(sq.hidden && isFriendly)) ctx.globalAlpha = 0.7;

          // Armored shoulders / body
          ctx.fillStyle =
            sq.faction === "player" ? "#0284c7" :
            sq.faction === "ally" ? "#4d7c3a" : "#b91c1c";
          ctx.strokeStyle =
            sq.faction === "enemy" ? "#fca5a5" : isAlly ? "#cfe3b8" : "#bae6fd";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(0, 0, radius, 0, Math.PI * 2);
          ctx.fill();
          if (hidingNow || sneakingNow) ctx.setLineDash([2.2, 2.2]);
          ctx.stroke();
          ctx.setLineDash([]);

          // Helmet visor glint
          ctx.fillStyle = sq.faction === "enemy" ? "#fde047" : isAlly ? "#bef264" : "#67e8f9";
          ctx.fillRect(1.5, -2.3, 3.4, 4.6);

          // Pulse rifle barrel
          ctx.strokeStyle = "#cbd5e1";
          ctx.lineWidth = sq.unitType === "heavy_repeater" ? 2.6 : 1.8;
          ctx.beginPath();
          ctx.moveTo(2, 2.5);
          ctx.lineTo(sq.unitType === "heavy_repeater" ? 13 : 10, 2.5);
          ctx.stroke();

          // Muzzle flash
          if (s.muzzleFlash > 0) {
            const hot = sq.action === "suppress";
            ctx.fillStyle = hot ? "rgba(251, 146, 60, 0.55)" : "rgba(254, 240, 138, 0.55)";
            ctx.beginPath();
            ctx.arc(12, 2.5, hot ? 6.2 : 5.4, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = sq.faction === "enemy" ? "#fecaca" : isAlly ? "#ecfccb" : "#e0f2fe";
            ctx.beginPath();
            ctx.arc(12, 2.5, 3.4, 0, Math.PI * 2);
            ctx.fill();
          }

          // Subtle reload micro-indicator
          if (s.reloadTimer > 0) {
            ctx.strokeStyle = "#fbbf24";
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(0, 0, radius + 2.5, 0, Math.PI * 1.2);
            ctx.stroke();
          }

          ctx.restore();
        }

        // Sleek minimal strength bar + optional PINNED indicator (clean board!)
        const barW = 36;
        const barH = 4;
        const bx = sq.x - barW / 2;
        const by = sq.y - 34;
        ctx.fillStyle = "rgba(10, 14, 22, 0.8)";
        ctx.fillRect(bx - 1, by - 1, barW + 2, barH + 2);
        const hpRatio = Math.max(0, sq.hp / sq.maxHp);
        ctx.fillStyle = isFriendly ? "#34d399" : "#f87171";
        ctx.fillRect(bx, by, barW * hpRatio, barH);

        // Suppression mini-bar if suppressed
        if (sq.suppression > 12) {
          ctx.fillStyle = "#f59e0b";
          ctx.fillRect(bx, by + barH + 1, barW * (sq.suppression / 100), 2.5);
        }

        // r9: motion chevrons + dust ticks behind a sprinting squad.
        const stateLabel = sim.squadStateLabel(sq);
        if (stateLabel === "RUNNING") {
          ctx.save();
          const back = sq.facing + Math.PI;
          const bxr = Math.cos(back), byr = Math.sin(back);
          const px = -byr, py = bxr;
          ctx.strokeStyle = "rgba(186, 230, 253, 0.8)";
          ctx.lineWidth = 1.8;
          for (let k = 0; k < 2; k++) {
            const d0 = 30 + k * 7;
            const cx = sq.x + bxr * d0, cy = sq.y + byr * d0;
            ctx.beginPath();
            ctx.moveTo(cx + px * 7 - bxr * 4, cy + py * 7 - byr * 4);
            ctx.lineTo(cx, cy);
            ctx.lineTo(cx - px * 7 - bxr * 4, cy - py * 7 - byr * 4);
            ctx.stroke();
          }
          ctx.fillStyle = "rgba(214, 196, 160, 0.55)";
          for (let k = 0; k < 3; k++) {
            const d0 = 26 + k * 6;
            ctx.beginPath();
            ctx.arc(sq.x + bxr * d0 + px * (k - 1) * 6, sq.y + byr * d0 + py * (k - 1) * 6, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        this.drawStatePill(ctx, sq, stateLabel);
      }
    }

    // r9: one compact action pill per squad, placed on the screen-below side of the
    // squad so it never covers the HP bar (which sits screen-left on phones, above on desktop).
    drawStatePill(ctx, sq, label) {
      if (!label) return;
      const colors = {
        "HIDING": "#34d399",
        "SNEAKING": "#2dd4bf",
        "RUNNING": "#7dd3fc",
        "MOVING": "#38bdf8",
        "FALLING BACK": "#93c5fd",
        "PINNED": "#f87171",
        "SUPPRESSING": "#fb923c",
        "FIRING": "#fca5a5",
        "OVERWATCH": "#fbbf24",
        "SMOKING": "#fcd34d",
        "HOLDING": "#cbd5e1"
      };
      const rot = this.view.rotated;
      // Screen-below direction in world coords: rotated phone -> world -x; desktop -> world +y.
      const cx = rot ? sq.x - 47 : sq.x;
      const cy = rot ? sq.y : sq.y + 45;
      ctx.save();
      ctx.translate(cx, cy);
      if (rot) ctx.rotate(Math.PI / 2);
      ctx.font = "800 15px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const w = ctx.measureText(label).width + 14;
      const h = 21;
      ctx.fillStyle = "rgba(10, 16, 26, 0.84)";
      ctx.strokeStyle = colors[label] || "#cbd5e1";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(-w / 2, -h / 2, w, h, 6);
      else ctx.rect(-w / 2, -h / 2, w, h);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillStyle = colors[label] || "#cbd5e1";
      ctx.fillText(label, 0, 0.5);
      ctx.restore();
    }

    drawProjectilesAndGrenades(ctx, sim) {
      // Glowing pulse bolts
      ctx.save();
      ctx.lineCap = "round";
      for (const p of sim.projectiles) {
        const len = 14;
        const mag = Math.hypot(p.vx, p.vy) || 1;
        const ux = p.vx / mag;
        const uy = p.vy / mag;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(p.x - ux * len, p.y - uy * len);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }

      // Arcing smoke canisters & pulse-frag grenades
      for (const g of sim.grenades) {
        const u = Math.min(1, g.t / g.dur);
        const x = g.sx + (g.tx - g.sx) * u;
        const y = g.sy + (g.ty - g.sy) * u - Math.sin(u * Math.PI) * 34;
        ctx.fillStyle = g.kind === "smoke" ? "#e2e8f0" : "#38bdf8";
        ctx.beginPath();
        ctx.arc(x, y, g.kind === "smoke" ? 4.2 : 4.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = g.kind === "smoke" ? "#fbbf24" : "#bae6fd";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    drawSmokes(ctx, sim) {
      for (const sm of sim.smokes) {
        ctx.save();
        const puffs = [
          { dx: 0, dy: 0, s: 1.0 },
          { dx: -18, dy: -12, s: 0.78 },
          { dx: 20, dy: -8, s: 0.8 },
          { dx: -12, dy: 16, s: 0.75 },
          { dx: 16, dy: 14, s: 0.76 }
        ];
        for (const pf of puffs) {
          const drift = Math.sin(sim.time * 0.9 + sm.seed + pf.dx) * 3.5;
          const grd = ctx.createRadialGradient(
            sm.x + pf.dx + drift, sm.y + pf.dy, 6,
            sm.x + pf.dx + drift, sm.y + pf.dy, sm.r * pf.s
          );
          grd.addColorStop(0, "rgba(218, 228, 240, " + (sm.alpha * 0.82).toFixed(2) + ")");
          grd.addColorStop(0.65, "rgba(155, 175, 198, " + (sm.alpha * 0.55).toFixed(2) + ")");
          grd.addColorStop(1, "rgba(110, 130, 150, 0)");
          ctx.fillStyle = grd;
          ctx.beginPath();
          ctx.arc(sm.x + pf.dx + drift, sm.y + pf.dy, sm.r * pf.s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    drawExplosions(ctx, sim) {
      for (const ex of sim.explosions) {
        const u = Math.min(1, ex.t / ex.dur);
        ctx.save();
        const r = 10 + ex.r * u;
        ctx.strokeStyle = "rgba(56, 189, 248, " + ((1 - u) * 0.95).toFixed(2) + ")";
        ctx.fillStyle = "rgba(125, 211, 252, " + ((1 - u) * 0.35).toFixed(2) + ")";
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.arc(ex.x, ex.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "rgba(251, 191, 36, " + ((1 - u) * 0.75).toFixed(2) + ")";
        ctx.beginPath();
        ctx.arc(ex.x, ex.y, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    drawDragPreview(ctx, sim, dragState) {
      if (!dragState || !dragState.dragging) return;
      const sq = sim.getSquad(sim.selectedSquadId);
      if (!sq || !sq.alive) return;
      ctx.save();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2.2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(sq.x, sq.y);
      ctx.lineTo(dragState.wx, dragState.wy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(dragState.wx, dragState.wy, 12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    drawCallouts(ctx, sim) {
      ctx.save();
      ctx.font = "800 11px sans-serif";
      ctx.textAlign = "center";
      for (const c of sim.callouts) {
        const a = Math.min(1, c.life / 0.5);
        ctx.globalAlpha = a;
        ctx.save();
        ctx.translate(c.x, c.y);
        if (this.view.rotated) ctx.rotate(Math.PI / 2);
        ctx.fillStyle = "#0b111c";
        ctx.fillText(c.text, 1, 1);
        ctx.fillStyle = c.color;
        ctx.fillText(c.text, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  global.CL4Render = {
    SciFiRenderer
  };
})(window);
