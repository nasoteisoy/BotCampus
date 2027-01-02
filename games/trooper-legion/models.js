// Trooper Legion — procedural low-poly 3D models for all 8 Trooper Legion & 8 Droid Host classes.
import * as THREE from './vendor/three.module.min.js?v=r1';

const MAT_CACHE = new Map();
function mat(color, roughness = 0.55, metalness = 0.15, emissive = 0x000000, emissiveIntensity = 0) {
  const key = `${color}_${roughness}_${metalness}_${emissive}_${emissiveIntensity}`;
  if (!MAT_CACHE.has(key)) {
    MAT_CACHE.set(key, new THREE.MeshStandardMaterial({
      color, roughness, metalness, emissive, emissiveIntensity,
    }));
  }
  return MAT_CACHE.get(key);
}

function addBox(parent, w, h, d, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCyl(parent, rt, rb, h, seg, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), m);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addSphere(parent, r, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), m);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// Build an armored Trooper Legion soldier (white segmented armor, dark undersuit, sculpted visor helmet)
function buildTrooper(cls, teamHex) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const armor = mat(0xf1f5f9, 0.35, 0.22);
  const dark = mat(0x1e293b, 0.7, 0.25);
  const accent = mat(teamHex, 0.4, 0.25);
  const gold = mat(0xf59e0b, 0.32, 0.55);
  const gunM = mat(0x334155, 0.4, 0.65);
  const visorM = mat(0x090d16, 0.15, 0.8);
  const medGreen = mat(0x22c55e, 0.35, 0.2, 0x16a34a, 0.25);

  const isHeavy = cls === 'hvy';
  const isCmd = cls === 'cmd';
  const isSnp = cls === 'snp';
  const isRkt = cls === 'rkt';
  const isMed = cls === 'med';
  const sc = isHeavy ? 1.14 : (isCmd ? 1.08 : 1.0);

  // Legs (articulated for stride)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.11 * sc, 0.38, 0);
  addCyl(leftLeg, 0.068 * sc, 0.058 * sc, 0.36, 7, armor, 0, -0.18, 0);
  addBox(leftLeg, 0.12 * sc, 0.08, 0.19 * sc, armor, 0, -0.35, 0.03);
  addBox(leftLeg, 0.09 * sc, 0.07, 0.09 * sc, accent, 0, -0.18, 0.05);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.11 * sc, 0.38, 0);
  addCyl(rightLeg, 0.068 * sc, 0.058 * sc, 0.36, 7, armor, 0, -0.18, 0);
  addBox(rightLeg, 0.12 * sc, 0.08, 0.19 * sc, armor, 0, -0.35, 0.03);
  addBox(rightLeg, 0.09 * sc, 0.07, 0.09 * sc, accent, 0, -0.18, 0.05);
  body.add(rightLeg);

  // Waist & Torso chestplate
  const torso = new THREE.Group();
  torso.position.set(0, 0.42, 0);
  body.add(torso);

  addBox(torso, 0.28 * sc, 0.1, 0.18 * sc, dark, 0, 0.04, 0);
  addBox(torso, 0.34 * sc, 0.34 * sc, 0.22 * sc, armor, 0, 0.24, 0);
  // Team chest stripe
  addBox(torso, 0.24 * sc, 0.09 * sc, 0.24 * sc, isCmd ? gold : (isMed ? medGreen : accent), 0, 0.3, 0);
  // Backpack
  addBox(torso, 0.24 * sc, 0.28 * sc, 0.12 * sc, isMed ? medGreen : armor, 0, 0.26, -0.16 * sc);
  if (isMed) {
    addBox(torso, 0.12, 0.04, 0.04, armor, 0, 0.27, -0.23 * sc);
    addBox(torso, 0.04, 0.12, 0.04, armor, 0, 0.27, -0.23 * sc);
  }

  // Shoulders & Pauldrons
  const pauldronM = isCmd ? gold : accent;
  addSphere(torso, 0.095 * sc, pauldronM, -0.21 * sc, 0.35 * sc, 0, 1.1, 0.85, 1.0);
  addSphere(torso, 0.095 * sc, pauldronM, 0.21 * sc, 0.35 * sc, 0, 1.1, 0.85, 1.0);
  if (isCmd) {
    // Flowing tactical kama / cape
    addBox(torso, 0.32, 0.34, 0.04, accent, 0, 0.06, -0.14, 0.22, 0, 0);
  }

  // Sculpted Helmet with dark T-visor & crest
  const head = new THREE.Group();
  head.position.set(0, 0.54 * sc, 0);
  torso.add(head);
  addSphere(head, 0.14 * sc, armor, 0, 0, 0, 0.96, 1.08, 1.04);
  addBox(head, 0.19 * sc, 0.045 * sc, 0.08 * sc, visorM, 0, 0.01, 0.11 * sc);
  addBox(head, 0.045 * sc, 0.1 * sc, 0.08 * sc, visorM, 0, -0.04, 0.11 * sc);
  // Helmet fin / crest
  addBox(head, 0.035 * sc, 0.08 * sc, 0.18 * sc, isCmd ? gold : accent, 0, 0.13 * sc, -0.01);
  if (isSnp) {
    // Recon macro-visor lens
    addBox(head, 0.21, 0.055, 0.08, mat(0x38bdf8, 0.2, 0.5, 0x0ea5e9, 0.6), 0, 0.03, 0.12);
  }

  // Arms & Weapon
  const weapon = new THREE.Group();
  weapon.position.set(0.18 * sc, 0.24 * sc, 0.12 * sc);
  torso.add(weapon);

  // Arms holding weapon
  addCyl(torso, 0.048 * sc, 0.045 * sc, 0.26, 6, armor, -0.2 * sc, 0.22 * sc, 0.09, 1.1, 0, -0.35);
  addCyl(torso, 0.048 * sc, 0.045 * sc, 0.26, 6, armor, 0.2 * sc, 0.22 * sc, 0.09, 1.2, 0, 0.15);

  if (isHeavy) {
    // Rotary repeater cannon
    addBox(weapon, 0.12, 0.13, 0.42, gunM, 0, -0.02, 0.14);
    addCyl(weapon, 0.045, 0.045, 0.36, 8, mat(0x64748b, 0.3, 0.8), 0, -0.02, 0.46, Math.PI / 2);
  } else if (isSnp) {
    // Long sniper rifle
    addBox(weapon, 0.06, 0.08, 0.56, gunM, 0, 0.02, 0.24);
    addCyl(weapon, 0.018, 0.018, 0.38, 6, gunM, 0, 0.03, 0.62, Math.PI / 2);
    addCyl(weapon, 0.024, 0.024, 0.14, 6, accent, 0, 0.08, 0.24, Math.PI / 2);
  } else if (isRkt) {
    // Shoulder rocket tube
    addCyl(weapon, 0.07, 0.07, 0.68, 8, gunM, 0.05, 0.18, 0.06, Math.PI / 2);
    addCyl(weapon, 0.08, 0.075, 0.1, 8, gold, 0.05, 0.18, 0.38, Math.PI / 2);
  } else {
    // Carbine rifle
    addBox(weapon, 0.065, 0.09, 0.42, gunM, 0, 0.02, 0.18);
    addCyl(weapon, 0.02, 0.02, 0.18, 6, gunM, 0, 0.03, 0.42, Math.PI / 2);
  }

  root.userData.rig = { body, torso, leftLeg, rightLeg, weapon, muzzleZ: isSnp ? 0.82 : 0.52, muzzleY: 0.68 };
  return root;
}

// Build a skinny articulated Droid Host unit (tan/ochre skeletal frame, distinct silhouette!)
function buildDroid(cls, teamHex) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const tan = mat(0xd6b07c, 0.48, 0.32);
  const darkMetal = mat(0x3f4756, 0.42, 0.68);
  const bronze = mat(0x9a6b43, 0.4, 0.55);
  const accent = mat(teamHex, 0.4, 0.3);
  const gold = mat(0xf59e0b, 0.3, 0.65);
  const opticRed = mat(0xef4444, 0.2, 0.3, 0xef4444, 0.9);
  const medGreen = mat(0x22c55e, 0.25, 0.3, 0x22c55e, 0.85);

  // Repair Drone is a hovering spherical utility droid!
  if (cls === 'med') {
    const torso = new THREE.Group();
    torso.position.set(0, 0.62, 0);
    body.add(torso);
    addSphere(torso, 0.22, darkMetal, 0, 0, 0, 1, 0.88, 1);
    addCyl(torso, 0.25, 0.25, 0.06, 12, accent, 0, 0, 0);
    addSphere(torso, 0.09, medGreen, 0, 0.02, 0.19);
    // Welder arms
    addCyl(torso, 0.025, 0.02, 0.24, 6, tan, -0.22, -0.1, 0.12, 0.6);
    addCyl(torso, 0.025, 0.02, 0.24, 6, tan, 0.22, -0.1, 0.12, 0.6);
    root.userData.rig = { body, torso, hover: true, muzzleZ: 0.35, muzzleY: 0.64 };
    return root;
  }

  const isHeavy = cls === 'hvy';
  const isCmd = cls === 'cmd';
  const isSnp = cls === 'snp';
  const isRkt = cls === 'rkt';
  const baseM = isHeavy ? darkMetal : (isSnp ? mat(0x475569, 0.45, 0.55) : (isCmd ? gold : tan));
  const sc = isHeavy ? 1.18 : 1.0;

  // Slender articulated droid legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.1 * sc, 0.46, 0);
  addCyl(leftLeg, 0.032 * sc, 0.026 * sc, 0.44, 6, baseM, 0, -0.22, 0);
  addSphere(leftLeg, 0.042 * sc, darkMetal, 0, -0.22, 0.02);
  addBox(leftLeg, 0.09 * sc, 0.045, 0.16 * sc, darkMetal, 0, -0.44, 0.03);
  body.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.1 * sc, 0.46, 0);
  addCyl(rightLeg, 0.032 * sc, 0.026 * sc, 0.44, 6, baseM, 0, -0.22, 0);
  addSphere(rightLeg, 0.042 * sc, darkMetal, 0, -0.22, 0.02);
  addBox(rightLeg, 0.09 * sc, 0.045, 0.16 * sc, darkMetal, 0, -0.44, 0.03);
  body.add(rightLeg);

  const torso = new THREE.Group();
  torso.position.set(0, 0.48, 0);
  body.add(torso);

  if (isHeavy) {
    // Broad metallic bruiser chassis (no skinny neck)
    addBox(torso, 0.44, 0.42, 0.28, darkMetal, 0, 0.26, 0);
    addBox(torso, 0.34, 0.12, 0.3, accent, 0, 0.34, 0.01);
    addSphere(torso, 0.045, opticRed, 0, 0.38, 0.15);
    addBox(torso, 0.14, 0.32, 0.16, darkMetal, -0.29, 0.24, 0.08, -0.4);
    addBox(torso, 0.14, 0.32, 0.16, darkMetal, 0.29, 0.24, 0.08, -0.4);
    addCyl(torso, 0.032, 0.032, 0.28, 6, bronze, 0.29, 0.18, 0.28, Math.PI / 2);
  } else {
    // Thin skeletal spine + chest plate + rectangular comms backpack
    addCyl(torso, 0.04, 0.035, 0.32, 6, darkMetal, 0, 0.16, 0);
    addBox(torso, 0.24, 0.16, 0.14, baseM, 0, 0.3, 0);
    addBox(torso, 0.18, 0.05, 0.16, isCmd ? gold : accent, 0, 0.31, 0);
    // Comms backpack with antenna
    addBox(torso, 0.16, 0.26, 0.1, baseM, 0, 0.28, -0.12);
    addCyl(torso, 0.01, 0.01, 0.26, 5, darkMetal, 0.06, 0.5, -0.12);

    // Iconic elongated skeletal head on thin neck
    addCyl(torso, 0.024, 0.024, 0.12, 6, darkMetal, 0, 0.44, 0);
    addBox(torso, 0.11, 0.11, 0.25, baseM, 0, 0.52, 0.05, 0.18);
    addSphere(torso, 0.032, opticRed, 0, 0.53, 0.16);
    if (isCmd) {
      addBox(torso, 0.22, 0.05, 0.12, gold, 0, 0.59, 0.02);
    }

    // Thin arms
    addCyl(torso, 0.026, 0.024, 0.28, 6, baseM, -0.17, 0.24, 0.09, 1.15, 0, -0.35);
    addCyl(torso, 0.026, 0.024, 0.28, 6, baseM, 0.17, 0.24, 0.09, 1.2, 0, 0.15);

    if (isRkt) {
      // Twin shoulder missile pods
      addBox(torso, 0.12, 0.14, 0.28, bronze, -0.2, 0.42, -0.02);
      addBox(torso, 0.12, 0.14, 0.28, bronze, 0.2, 0.42, -0.02);
      addCyl(torso, 0.035, 0.035, 0.08, 6, gold, -0.2, 0.42, 0.14, Math.PI / 2);
      addCyl(torso, 0.035, 0.035, 0.08, 6, gold, 0.2, 0.42, 0.14, Math.PI / 2);
    }
  }

  const weapon = new THREE.Group();
  weapon.position.set(0.15, 0.24, 0.14);
  torso.add(weapon);
  if (!isHeavy) {
    const len = isSnp ? 0.68 : 0.44;
    addBox(weapon, 0.045, 0.065, len, darkMetal, 0, 0.02, len * 0.42);
  }

  root.userData.rig = { body, torso, leftLeg, rightLeg, weapon, muzzleZ: isSnp ? 0.85 : 0.55, muzzleY: 0.72 };
  return root;
}

// Build Vehicles (Light Walker & Heavy Tank) for both factions
function buildVehicle(faction, cls, teamHex) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const white = mat(0xe2e8f0, 0.38, 0.25);
  const hullDark = mat(0x334155, 0.45, 0.55);
  const tan = mat(0xc79a63, 0.46, 0.35);
  const bronze = mat(0x855834, 0.42, 0.45);
  const accent = mat(teamHex, 0.38, 0.3);
  const gold = mat(0xf59e0b, 0.35, 0.5);
  const opticRed = mat(0xef4444, 0.2, 0.3, 0xef4444, 0.9);

  if (cls === 'wlk' && faction === 'legion') {
    // Scout Walker: bipedal chicken-walker with armored cab, pilot & twin nose cannons
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.2, 0.56, 0);
    addBox(leftLeg, 0.09, 0.36, 0.11, hullDark, 0, -0.16, -0.05, 0.32);
    addBox(leftLeg, 0.08, 0.36, 0.1, white, 0, -0.4, 0.04, -0.25);
    addBox(leftLeg, 0.16, 0.06, 0.26, hullDark, 0, -0.54, 0.07);
    body.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.2, 0.56, 0);
    addBox(rightLeg, 0.09, 0.36, 0.11, hullDark, 0, -0.16, -0.05, 0.32);
    addBox(rightLeg, 0.08, 0.36, 0.1, white, 0, -0.4, 0.04, -0.25);
    addBox(rightLeg, 0.16, 0.06, 0.26, hullDark, 0, -0.54, 0.07);
    body.add(rightLeg);

    const torso = new THREE.Group();
    torso.position.set(0, 0.62, 0);
    body.add(torso);
    addBox(torso, 0.38, 0.28, 0.52, white, 0, 0.14, 0.04);
    addBox(torso, 0.4, 0.1, 0.36, accent, 0, 0.2, 0.12);
    // Pilot head
    addSphere(torso, 0.1, white, 0, 0.35, -0.06);
    // Nose cannon
    const weapon = new THREE.Group();
    torso.add(weapon);
    addCyl(weapon, 0.032, 0.032, 0.42, 7, hullDark, 0, 0.08, 0.42, Math.PI / 2);
    root.userData.rig = { body, torso, leftLeg, rightLeg, weapon, muzzleZ: 0.68, muzzleY: 0.72 };
    return root;
  }

  if (cls === 'wlk' && faction === 'host') {
    // Tri-Strider: sleek 3-legged spider walker with dome & central laser
    const torso = new THREE.Group();
    torso.position.set(0, 0.58, 0);
    body.add(torso);
    addSphere(torso, 0.24, bronze, 0, 0.08, 0, 1.1, 0.85, 1.15);
    addCyl(torso, 0.28, 0.24, 0.08, 10, accent, 0, 0.04, 0);
    addSphere(torso, 0.07, opticRed, 0, 0.1, 0.24);
    const weapon = new THREE.Group();
    torso.add(weapon);
    addCyl(weapon, 0.035, 0.035, 0.44, 7, hullDark, 0, 0.04, 0.36, Math.PI / 2);
    // 3 splayed legs
    const angles = [0.55, -0.55, Math.PI];
    angles.forEach(a => {
      const lx = Math.sin(a) * 0.34, lz = Math.cos(a) * 0.34;
      addCyl(body, 0.04, 0.03, 0.68, 6, hullDark, lx, 0.3, lz, Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35);
    });
    root.userData.rig = { body, torso, weapon, muzzleZ: 0.65, muzzleY: 0.64 };
    return root;
  }

  if (cls === 'tnk' && faction === 'legion') {
    // Assault Walker: six-legged armored crawler with heavy top cannon
    const torso = new THREE.Group();
    torso.position.set(0, 0.42, 0);
    body.add(torso);
    addBox(torso, 0.66, 0.34, 0.86, white, 0, 0.12, 0);
    addBox(torso, 0.68, 0.1, 0.62, accent, 0, 0.2, 0.04);
    addBox(torso, 0.34, 0.16, 0.24, mat(0x0ea5e9, 0.2, 0.6, 0x0284c7, 0.35), 0, 0.14, 0.38);
    // 6 stout walker legs
    for (const sx of [-0.38, 0.38]) {
      for (const sz of [-0.28, 0, 0.28]) {
        addBox(body, 0.11, 0.38, 0.11, hullDark, sx, 0.2, sz, 0, 0, sx > 0 ? -0.22 : 0.22);
      }
    }
    const weapon = new THREE.Group();
    weapon.position.set(0, 0.36, 0);
    torso.add(weapon);
    addBox(weapon, 0.26, 0.16, 0.32, hullDark, 0, 0, -0.02);
    addCyl(weapon, 0.05, 0.055, 0.68, 8, hullDark, 0, 0.02, 0.4, Math.PI / 2);
    addCyl(weapon, 0.06, 0.06, 0.1, 8, gold, 0, 0.02, 0.72, Math.PI / 2);
    root.userData.rig = { body, torso, weapon, muzzleZ: 0.82, muzzleY: 0.8 };
    return root;
  }

  // Siege Hovertank (Droid Host heavy tank): wide curved hover-hull + tall turret cannon
  const torso = new THREE.Group();
  torso.position.set(0, 0.28, 0);
  body.add(torso);
  addCyl(torso, 0.46, 0.52, 0.2, 12, tan, 0, 0, 0.05);
  addBox(torso, 0.78, 0.16, 0.52, tan, 0, 0.04, -0.14);
  addBox(torso, 0.62, 0.12, 0.36, accent, 0, 0.14, -0.12);
  // Sweeping prow
  addBox(torso, 0.56, 0.1, 0.38, bronze, 0, -0.02, 0.34, 0.22);
  const weapon = new THREE.Group();
  weapon.position.set(0, 0.28, -0.1);
  torso.add(weapon);
  addSphere(weapon, 0.22, tan, 0, 0.02, 0, 1.0, 0.75, 1.2);
  addCyl(weapon, 0.048, 0.055, 0.78, 8, hullDark, 0, 0.04, 0.46, Math.PI / 2);
  addCyl(weapon, 0.06, 0.06, 0.1, 8, gold, 0, 0.04, 0.82, Math.PI / 2);
  root.userData.rig = { body, torso, weapon, hover: true, muzzleZ: 0.86, muzzleY: 0.6 };
  return root;
}

export function createUnitMesh(unit, isFriendly) {
  const teamHex = isFriendly ? 0x3b82f6 : 0xef4444;
  let model;
  if (unit.cls === 'wlk' || unit.cls === 'tnk') {
    model = buildVehicle(unit.faction, unit.cls, teamHex);
  } else if (unit.faction === 'legion') {
    model = buildTrooper(unit.cls, teamHex);
  } else {
    model = buildDroid(unit.cls, teamHex);
  }

  // Subtle base ring (team color, or gold ring for Commander!) — NO text, NO floating badges.
  const baseRingMat = new THREE.MeshBasicMaterial({
    color: unit.cls === 'cmd' ? 0xf59e0b : teamHex,
    transparent: true,
    opacity: unit.cls === 'cmd' ? 0.9 : 0.6,
    side: THREE.DoubleSide,
  });
  const baseRing = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.44, 24), baseRingMat);
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.025;
  model.add(baseRing);

  // Minimal 3D ground HP arc just inside the base ring (no text, clean tabletop clarity)
  const hpArcMat = new THREE.MeshBasicMaterial({
    color: 0x22c55e,
    transparent: true,
    opacity: 0.88,
    side: THREE.DoubleSide,
  });
  const hpArc = new THREE.Mesh(new THREE.RingGeometry(0.29, 0.34, 24, 1, 0, Math.PI * 2), hpArcMat);
  hpArc.rotation.x = -Math.PI / 2;
  hpArc.position.y = 0.03;
  model.add(hpArc);

  model.userData.baseRing = baseRing;
  model.userData.hpArc = hpArc;
  model.userData.hpRatio = 1;
  model.userData.unitId = unit.id;
  return model;
}

export function updateUnitHpArc(model, ratio) {
  const clamped = Math.max(0.01, Math.min(1, ratio));
  if (Math.abs((model.userData.hpRatio || 1) - clamped) < 0.01) return;
  model.userData.hpRatio = clamped;
  const arc = model.userData.hpArc;
  if (!arc) return;
  arc.geometry.dispose();
  arc.geometry = new THREE.RingGeometry(0.29, 0.34, 24, 1, 0, Math.PI * 2 * clamped);
  arc.material.color.setHex(clamped > 0.55 ? 0x22c55e : (clamped > 0.28 ? 0xf59e0b : 0xef4444));
}

export function createTerrainProp(type) {
  const g = new THREE.Group();
  if (type === 'half') {
    // Low sandstone rock ridge + plasteel tactical barricade
    const rockM = mat(0xb46238, 0.88, 0.05);
    const barM = mat(0x64748b, 0.5, 0.45);
    addBox(g, 0.78, 0.26, 0.22, rockM, 0, 0.13, 0.1, 0, 0.12);
    addBox(g, 0.46, 0.2, 0.2, barM, -0.1, 0.1, -0.12, 0, -0.15);
    addBox(g, 0.28, 0.18, 0.24, rockM, 0.22, 0.09, -0.08, 0, 0.3);
  } else if (type === 'full') {
    // Tall stratified red-ochre mesa pillar blocking LoS
    const rock1 = mat(0x9a4b29, 0.9, 0.04);
    const rock2 = mat(0xb85e36, 0.86, 0.04);
    addCyl(g, 0.36, 0.44, 0.95, 7, rock1, 0, 0.475, 0);
    addCyl(g, 0.28, 0.37, 0.65, 7, rock2, 0.02, 1.25, -0.02);
    addBox(g, 0.34, 0.28, 0.3, rock1, -0.16, 0.14, 0.16, 0, 0.4);
  }
  return g;
}
