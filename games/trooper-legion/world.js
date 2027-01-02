// Trooper Legion — Three.js tilted 3D battlefield renderer, animations, bolts, and touch/mouse picking.
import * as THREE from './vendor/three.module.min.js?v=r1';
import { GRID_W, GRID_H } from './data.js?v=r1';
import { createUnitMesh, updateUnitHpArc, createTerrainProp } from './models.js?v=r1';

const TILE = 1.18;
const BOARD_W = GRID_W * TILE;
const BOARD_H = GRID_H * TILE;

export function gridToWorld(x, z, tileType = 'open') {
  const wx = (x - (GRID_W - 1) / 2) * TILE;
  const wz = (z - (GRID_H - 1) / 2) * TILE;
  const wy = tileType === 'high' ? 0.34 : 0;
  return new THREE.Vector3(wx, wy, wz);
}

export class BattleWorld {
  constructor(canvas, { onTapTile, onTapUnit }) {
    this.canvas = canvas;
    this.onTapTile = onTapTile;
    this.onTapUnit = onTapUnit;
    this.reducedMotion = false;
    this.mySide = 'p1';

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x281814);
    this.scene.fog = new THREE.Fog(0x281814, 24, 52);

    this.camera = new THREE.PerspectiveCamera(44, 1, 0.1, 120);
    this.camTarget = new THREE.Vector3(0, 0, 1.8);
    this.camYaw = 0;
    this.camPitch = 0.84; // tilted ~48 deg
    this.camDist = 17.5;
    this.shake = 0;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.setupLights();

    this.boardGroup = new THREE.Group();
    this.unitGroup = new THREE.Group();
    this.ringGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.scene.add(this.boardGroup, this.unitGroup, this.ringGroup, this.fxGroup);

    this.tileMeshes = [];
    this.unitModels = new Map();
    this.activeBolts = [];
    this.particles = [];
    this.activeAnims = [];
    this.state = null;

    this.raycaster = new THREE.Raycaster();
    this.setupInput();
    this.resize();
    this.clock = new THREE.Clock();
    this.running = true;
    this.renderer.setAnimationLoop(() => this.tick());
  }

  setupLights() {
    const hemi = new THREE.HemisphereLight(0xffeedd, 0x5c3422, 0.85);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1dc, 1.35);
    sun.position.set(11, 20, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -13;
    sun.shadow.camera.right = 13;
    sun.shadow.camera.top = 14;
    sun.shadow.camera.bottom = -14;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 45;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x60a5fa, 0.35);
    rim.position.set(-10, 8, -12);
    this.scene.add(rim);
  }

  resize() {
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    // Slightly pull back on narrow portrait phones so the full width fits nicely
    if (w < h && this.camDist < 18) this.camDist = 19.5;
    this.updateCamera();
  }

  updateCamera() {
    const sx = this.shake > 0.01 && !this.reducedMotion ? (Math.random() - 0.5) * this.shake : 0;
    const sy = this.shake > 0.01 && !this.reducedMotion ? (Math.random() - 0.5) * this.shake : 0;
    const hDist = Math.cos(this.camPitch) * this.camDist;
    const vDist = Math.sin(this.camPitch) * this.camDist;
    this.camera.position.set(
      this.camTarget.x + Math.sin(this.camYaw) * hDist + sx,
      this.camTarget.y + vDist + sy,
      this.camTarget.z + Math.cos(this.camYaw) * hDist
    );
    this.camera.lookAt(this.camTarget);
  }

  zoomBy(delta) {
    this.camDist = Math.max(9, Math.min(28, this.camDist + delta));
    this.updateCamera();
  }

  rotateBy(rad) {
    this.camYaw += rad;
    this.updateCamera();
  }

  centerCamera() {
    this.camTarget.set(0, 0, this.mySide === 'p1' ? 1.5 : -1.5);
    this.camYaw = this.mySide === 'p1' ? 0 : Math.PI;
    this.camDist = window.innerWidth < window.innerHeight ? 19.5 : 16.5;
    this.updateCamera();
  }

  focusTile(x, z) {
    const p = gridToWorld(x, z, 'open');
    this.camTarget.lerp(new THREE.Vector3(p.x, 0, p.z), 0.35);
    this.updateCamera();
  }

  buildBoard(grid) {
    while (this.boardGroup.children.length) this.boardGroup.remove(this.boardGroup.children[0]);
    this.tileMeshes = [];

    // Canyon desert outer floor
    const floorM = new THREE.MeshStandardMaterial({ color: 0x5c3422, roughness: 0.95 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(70, 70), floorM);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.18;
    floor.receiveShadow = true;
    this.boardGroup.add(floor);

    // Board pedestal frame
    const frameM = new THREE.MeshStandardMaterial({ color: 0x3b2319, roughness: 0.85 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.5, 0.24, BOARD_H + 0.5), frameM);
    frame.position.y = -0.13;
    frame.receiveShadow = true;
    this.boardGroup.add(frame);

    const tileGeo = new THREE.BoxGeometry(TILE - 0.05, 0.08, TILE - 0.05);
    const highGeo = new THREE.BoxGeometry(TILE - 0.04, 0.42, TILE - 0.04);

    const matOpenA = new THREE.MeshStandardMaterial({ color: 0xc98a5b, roughness: 0.88 });
    const matOpenB = new THREE.MeshStandardMaterial({ color: 0xc08152, roughness: 0.88 });
    const matHalf = new THREE.MeshStandardMaterial({ color: 0xa6693f, roughness: 0.9 });
    const matHigh = new THREE.MeshStandardMaterial({ color: 0xd9a16c, roughness: 0.82 });
    const matFull = new THREE.MeshStandardMaterial({ color: 0x8d4c2c, roughness: 0.92 });

    for (let z = 0; z < GRID_H; z++) {
      for (let x = 0; x < GRID_W; x++) {
        const t = grid[z][x];
        const pos = gridToWorld(x, z, 'open');
        const isHigh = t === 'high';
        const m = t === 'high' ? matHigh : (t === 'half' ? matHalf : (t === 'full' ? matFull : ((x + z) % 2 ? matOpenA : matOpenB)));
        const mesh = new THREE.Mesh(isHigh ? highGeo : tileGeo, m);
        mesh.position.set(pos.x, isHigh ? 0.13 : -0.04, pos.z);
        mesh.receiveShadow = true;
        mesh.castShadow = isHigh;
        mesh.userData = { tileX: x, tileZ: z, tileType: t };
        this.boardGroup.add(mesh);
        this.tileMeshes.push(mesh);

        if (t === 'half' || t === 'full') {
          const prop = createTerrainProp(t);
          prop.position.set(pos.x, 0, pos.z);
          this.boardGroup.add(prop);
        }
      }
    }
  }

  syncState(state, mySide = 'p1') {
    this.mySide = mySide;
    const isNewBoard = !this.state || this.state.seed !== state.seed;
    this.state = state;
    if (isNewBoard) {
      this.buildBoard(state.grid);
      this.centerCamera();
      for (const m of this.unitModels.values()) this.unitGroup.remove(m);
      this.unitModels.clear();
    }

    const seen = new Set();
    for (const u of state.units) {
      seen.add(u.id);
      let model = this.unitModels.get(u.id);
      if (!model) {
        model = createUnitMesh(u, u.side === mySide);
        const pos = gridToWorld(u.x, u.z, state.grid[u.z][u.x]);
        model.position.copy(pos);
        model.rotation.y = u.facing || 0;
        this.unitGroup.add(model);
        this.unitModels.set(u.id, model);
      }
      updateUnitHpArc(model, u.hp / u.maxHp);
      // Dim friendly units that finished acting this turn
      const done = u.alive && u.side === state.activeSide && u.acted;
      if (model.userData.baseRing) {
        model.userData.baseRing.material.opacity = u.cls === 'cmd' ? 0.92 : (done ? 0.22 : 0.65);
      }
      if (!u.alive && !model.userData.dying) {
        model.visible = false;
      } else if (u.alive) {
        model.visible = true;
        // Snap position if not currently mid-move animation
        if (!model.userData.animating) {
          const pos = gridToWorld(u.x, u.z, state.grid[u.z][u.x]);
          model.position.copy(pos);
          model.rotation.y = u.facing || 0;
        }
      }
    }
    for (const [id, m] of this.unitModels) {
      if (!seen.has(id)) {
        this.unitGroup.remove(m);
        this.unitModels.delete(id);
      }
    }
  }

  setHighlights({ selected = null, moves = [], targets = [], allies = [], previewTarget = null }) {
    while (this.ringGroup.children.length) this.ringGroup.remove(this.ringGroup.children[0]);
    if (!this.state) return;

    const addRing = (x, z, color, rIn, rOut, opacity = 0.78) => {
      const pos = gridToWorld(x, z, this.state.grid[z][x]);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(rIn, rOut, 24),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(pos.x, pos.y + 0.04, pos.z);
      this.ringGroup.add(ring);
    };

    if (selected) addRing(selected.x, selected.z, 0x3b82f6, 0.44, 0.54, 0.95);
    for (const m of moves) addRing(m.x, m.z, 0x3b82f6, 0.16, 0.34, 0.55);
    for (const t of targets) addRing(t.unit.x, t.unit.z, 0xef4444, 0.45, 0.56, 0.9);
    for (const a of allies) addRing(a.unit.x, a.unit.z, 0x22c55e, 0.45, 0.56, 0.9);
    if (previewTarget) addRing(previewTarget.x, previewTarget.z, 0xf59e0b, 0.5, 0.62, 0.98);
  }

  playEvent(ev, sfx) {
    if (!ev || !this.state) return Promise.resolve();
    if (ev.type === 'move') return this.animateMove(ev, sfx);
    if (ev.type === 'attack') return this.animateAttack(ev, sfx);
    if (ev.type === 'heal' || ev.type === 'buff') return this.animateHeal(ev, sfx);
    return Promise.resolve();
  }

  animateMove(ev, sfx) {
    const model = this.unitModels.get(ev.unitId);
    if (!model || !ev.path || ev.path.length < 2) return Promise.resolve();
    const pts = ev.path.map(([x, z]) => gridToWorld(x, z, this.state.grid[z][x]));
    const dur = this.reducedMotion ? 0.08 : Math.min(0.9, 0.14 * (pts.length - 1));
    model.userData.animating = true;
    if (sfx) sfx.step();
    return new Promise(resolve => {
      this.activeAnims.push({
        t: 0, dur,
        update: (p) => {
          const segF = p * (pts.length - 1);
          const idx = Math.min(pts.length - 2, Math.floor(segF));
          const frac = segF - idx;
          model.position.lerpVectors(pts[idx], pts[idx + 1], frac);
          const dx = pts[idx + 1].x - pts[idx].x;
          const dz = pts[idx + 1].z - pts[idx].z;
          if (Math.abs(dx) + Math.abs(dz) > 0.001) model.rotation.y = Math.atan2(dx, dz);
          const rig = model.userData.rig;
          if (rig && rig.leftLeg && rig.rightLeg && !this.reducedMotion) {
            const swing = Math.sin(p * Math.PI * (pts.length - 1) * 2) * 0.55;
            rig.leftLeg.rotation.x = swing;
            rig.rightLeg.rotation.x = -swing;
          }
        },
        done: () => {
          model.position.copy(pts[pts.length - 1]);
          model.userData.animating = false;
          const rig = model.userData.rig;
          if (rig && rig.leftLeg && rig.rightLeg) {
            rig.leftLeg.rotation.x = 0;
            rig.rightLeg.rotation.x = 0;
          }
          resolve();
        },
      });
    });
  }

  animateAttack(ev, sfx) {
    const shooter = this.unitModels.get(ev.shooterId);
    const fromP = gridToWorld(ev.from[0], ev.from[1], this.state.grid[ev.from[1]][ev.from[0]]);
    const toP = gridToWorld(ev.to[0], ev.to[1], this.state.grid[ev.to[1]][ev.to[0]]);
    fromP.y += 0.68;
    toP.y += 0.62;
    if (shooter) shooter.rotation.y = Math.atan2(toP.x - fromP.x, toP.z - fromP.z);

    const isFriendly = ev.shooterSide === this.mySide;
    const isExplosive = ev.shooterCls === 'rkt' || ev.shooterCls === 'tnk' || ev.special === 'salvo' || ev.special === 'siege';
    const boltColor = isExplosive ? 0xf59e0b : (isFriendly ? 0x3b82f6 : 0xef4444);

    if (sfx) {
      if (isExplosive) sfx.rocket();
      else if (ev.shooterCls === 'snp') sfx.sniper();
      else sfx.blaster(ev.shooterCls === 'hvy' || ev.shooterCls === 'wlk');
    }

    // Spawn blaster bolt / shell
    const boltGeo = isExplosive
      ? new THREE.SphereGeometry(0.11, 8, 6)
      : new THREE.CylinderGeometry(0.036, 0.036, 0.72, 6);
    if (!isExplosive) boltGeo.rotateX(Math.PI / 2);
    const boltMat = new THREE.MeshBasicMaterial({ color: boltColor });
    const bolt = new THREE.Mesh(boltGeo, boltMat);
    bolt.position.copy(fromP);
    bolt.lookAt(toP);
    this.fxGroup.add(bolt);

    const missOffset = ev.hit ? new THREE.Vector3() : new THREE.Vector3((Math.random() > 0.5 ? 1 : -1) * 0.55, 0.25, 0);
    const endP = toP.clone().add(missOffset);
    const dur = this.reducedMotion ? 0.08 : 0.24;

    return new Promise(resolve => {
      this.activeAnims.push({
        t: 0, dur,
        update: (p) => {
          bolt.position.lerpVectors(fromP, endP, p);
          if (isExplosive) bolt.position.y += Math.sin(p * Math.PI) * 0.9;
        },
        done: () => {
          this.fxGroup.remove(bolt);
          boltGeo.dispose(); boltMat.dispose();
          if (ev.hit) {
            if (sfx) isExplosive ? sfx.explosion() : sfx.hit();
            this.shake = isExplosive ? 0.36 : 0.14;
            for (const h of ev.hits) {
              const hpPos = gridToWorld(h.x, h.z, this.state.grid[h.z][h.x]);
              hpPos.y += 0.5;
              this.spawnSparks(hpPos, isExplosive ? 0xf59e0b : boltColor, h.died ? 18 : 9);
              const tm = this.unitModels.get(h.unitId);
              if (tm) {
                this.flashModel(tm);
                if (h.died) this.animateDeath(tm);
              }
            }
          } else if (sfx) {
            sfx.miss();
          }
          setTimeout(resolve, this.reducedMotion ? 40 : 220);
        },
      });
    });
  }

  animateHeal(ev, sfx) {
    if (sfx) sfx.heal();
    const color = ev.special === 'overdrive' ? 0xf59e0b : 0x22c55e;
    for (const t of (ev.targets || [])) {
      const p = gridToWorld(t.x, t.z, this.state.grid[t.z][t.x]);
      p.y += 0.45;
      this.spawnSparks(p, color, 12);
    }
    return new Promise(r => setTimeout(r, this.reducedMotion ? 40 : 240));
  }

  flashModel(model) {
    const saved = [];
    model.traverse(obj => {
      if (obj.isMesh && obj.material && obj.material.emissive) {
        saved.push({ obj, mat: obj.material });
        obj.material = obj.material.clone();
        obj.material.emissive.setHex(0xffffff);
        obj.material.emissiveIntensity = 0.85;
      }
    });
    setTimeout(() => {
      for (const s of saved) {
        const tmp = s.obj.material;
        s.obj.material = s.mat;
        tmp.dispose();
      }
    }, 150);
  }

  animateDeath(model) {
    model.userData.dying = true;
    const dur = this.reducedMotion ? 0.08 : 0.48;
    const startY = model.position.y;
    this.activeAnims.push({
      t: 0, dur,
      update: (p) => {
        model.rotation.x = p * (Math.PI / 2);
        model.position.y = startY - p * 0.25;
      },
      done: () => {
        model.visible = false;
        model.rotation.x = 0;
        model.userData.dying = false;
      },
    });
  }

  spawnSparks(pos, colorHex, count = 10) {
    if (this.reducedMotion) return;
    const geo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos);
      const a = Math.random() * Math.PI * 2;
      const spd = 1.6 + Math.random() * 2.6;
      this.fxGroup.add(m);
      this.particles.push({
        mesh: m,
        vx: Math.cos(a) * spd,
        vy: 1.5 + Math.random() * 2.8,
        vz: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.25,
        age: 0,
      });
    }
  }

  setupInput() {
    let dragging = false, moved = false, startX = 0, startY = 0, lastX = 0, lastY = 0;
    let pinchDist = 0;

    const getPinch = (touches) => Math.hypot(
      touches[0].clientX - touches[1].clientX,
      touches[0].clientY - touches[1].clientY
    );

    const onDown = (x, y) => { dragging = true; moved = false; startX = lastX = x; startY = lastY = y; };
    const onMove = (x, y) => {
      if (!dragging) return;
      const dx = x - lastX, dy = y - lastY;
      if (Math.hypot(x - startX, y - startY) > 7) moved = true;
      lastX = x; lastY = y;
      if (moved) {
        const panScale = this.camDist * 0.0014;
        const cos = Math.cos(this.camYaw), sin = Math.sin(this.camYaw);
        this.camTarget.x = Math.max(-7.5, Math.min(7.5, this.camTarget.x - (dx * cos + dy * sin) * panScale));
        this.camTarget.z = Math.max(-9.5, Math.min(9.5, this.camTarget.z - (dy * cos - dx * sin) * panScale));
        this.updateCamera();
      }
    };
    const onUp = (x, y) => {
      if (!dragging) return;
      dragging = false;
      if (!moved) this.pickAt(x, y);
    };

    this.canvas.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch') return;
      onDown(e.clientX, e.clientY);
    });
    window.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      onMove(e.clientX, e.clientY);
    });
    window.addEventListener('pointerup', e => {
      if (e.pointerType === 'touch') return;
      onUp(e.clientX, e.clientY);
    });

    this.canvas.addEventListener('touchstart', e => {
      if (e.touches.length === 2) {
        dragging = false;
        pinchDist = getPinch(e.touches);
      } else if (e.touches.length === 1) {
        onDown(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });
    this.canvas.addEventListener('touchmove', e => {
      if (e.touches.length === 2) {
        const d = getPinch(e.touches);
        if (pinchDist > 0) this.zoomBy((pinchDist - d) * 0.045);
        pinchDist = d;
      } else if (e.touches.length === 1) {
        onMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    }, { passive: true });
    this.canvas.addEventListener('touchend', e => {
      if (e.touches.length === 0 && e.changedTouches.length === 1) {
        onUp(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      }
      pinchDist = 0;
    });

    this.canvas.addEventListener('wheel', e => {
      e.preventDefault();
      this.zoomBy(Math.sign(e.deltaY) * 1.4);
    }, { passive: false });
  }

  pickAt(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    // Check units first
    const unitHits = this.raycaster.intersectObjects(this.unitGroup.children, true);
    if (unitHits.length) {
      let o = unitHits[0].object;
      while (o && !o.userData.unitId) o = o.parent;
      if (o && o.userData.unitId && this.onTapUnit) {
        this.onTapUnit(o.userData.unitId);
        return;
      }
    }

    // Check board tiles
    const tileHits = this.raycaster.intersectObjects(this.tileMeshes, false);
    if (tileHits.length && this.onTapTile) {
      const { tileX, tileZ } = tileHits[0].object.userData;
      this.onTapTile(tileX, tileZ);
    }
  }

  tick() {
    if (!this.running) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    const now = this.clock.elapsedTime;

    // Gentle idle breathing / hover bob
    if (!this.reducedMotion) {
      for (const m of this.unitModels.values()) {
        if (!m.visible || m.userData.dying) continue;
        const rig = m.userData.rig;
        if (!rig || !rig.torso) continue;
        if (rig.hover) {
          rig.torso.position.y = (rig.muzzleY > 0.62 ? 0.62 : 0.28) + Math.sin(now * 3.2 + m.position.x) * 0.04;
        } else if (!m.userData.animating) {
          rig.torso.scale.y = 1 + Math.sin(now * 2.4 + m.position.x) * 0.015;
        }
      }
    }

    // Step active animations
    for (let i = this.activeAnims.length - 1; i >= 0; i--) {
      const a = this.activeAnims[i];
      a.t += dt;
      const p = Math.min(1, a.t / a.dur);
      a.update(p);
      if (p >= 1) {
        this.activeAnims.splice(i, 1);
        a.done();
      }
    }

    // Step particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += dt;
      pt.vy -= 8.5 * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y = Math.max(0.05, pt.mesh.position.y + pt.vy * dt);
      pt.mesh.position.z += pt.vz * dt;
      const s = Math.max(0.01, 1 - pt.age / pt.life);
      pt.mesh.scale.setScalar(s);
      if (pt.age >= pt.life) {
        this.fxGroup.remove(pt.mesh);
        this.particles.splice(i, 1);
      }
    }

    if (this.shake > 0.005) {
      this.shake *= Math.pow(0.04, dt);
      this.updateCamera();
    }

    this.renderer.render(this.scene, this.camera);
  }
}
