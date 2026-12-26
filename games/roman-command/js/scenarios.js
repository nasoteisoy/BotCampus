// Historical-inspired Roman battlefield scenarios (10,080 Romans vs 10,000 Enemies)
export const WORLD_W = 3600;
export const WORLD_H = 2400;

export const SCENARIOS = {
  trebia: {
    id: "trebia",
    name: "Valley of Trebia",
    river: null,
    hills: [
      { x: 1800, y: 2140, rx: 950, ry: 260, label: "Roman Ridge" },
      { x: 1800, y: 280, rx: 980, ry: 250, label: "Enemy Ridge" },
      { x: 520, y: 1220, rx: 280, ry: 210 },
      { x: 3080, y: 1200, rx: 290, ry: 210 }
    ],
    groves: [
      { x: 420, y: 920, r: 90 },
      { x: 640, y: 1550, r: 80 },
      { x: 3160, y: 960, r: 95 },
      { x: 2950, y: 1540, r: 85 }
    ],
    enemyAggression: 0.72,
    generalPos: { x: 1800, y: 2100 }
  },
  cannae: {
    id: "cannae",
    name: "Cannae Ridge",
    river: null,
    hills: [
      { x: 1800, y: 2130, rx: 900, ry: 250 },
      { x: 1800, y: 310, rx: 920, ry: 240 },
      { x: 1800, y: 1180, rx: 420, ry: 170 }
    ],
    groves: [
      { x: 360, y: 1180, r: 100 },
      { x: 3240, y: 1180, r: 100 }
    ],
    enemyAggression: 0.88,
    generalPos: { x: 1800, y: 2110 }
  },
  river: {
    id: "river",
    name: "River Crossing",
    river: {
      y: 1140,
      width: 115,
      fords: [980, 1800, 2620],
      fordWidth: 270
    },
    hills: [
      { x: 1800, y: 2140, rx: 960, ry: 250 },
      { x: 1800, y: 280, rx: 960, ry: 240 }
    ],
    groves: [
      { x: 460, y: 1500, r: 85 },
      { x: 3140, y: 1480, r: 85 },
      { x: 520, y: 780, r: 85 },
      { x: 3080, y: 780, r: 85 }
    ],
    enemyAggression: 0.78,
    generalPos: { x: 1800, y: 2100 }
  }
};

export function buildArmySpecs(scenarioId) {
  const units = [];
  let nextId = 1;
  const add = (spec) => units.push({ id: nextId++, ...spec });

  const isCannae = scenarioId === "cannae";

  // =========================================================================
  // ROMAN ARMY: 10,080 COMBAT SOLDIERS + 4 LEADERS + GENERAL ON HORSEBACK
  // =========================================================================
  // 1) 4 Archer Auxilia (4 x 140 = 560) — forward skirmish screen
  const archerXs = [1140, 1580, 2020, 2460];
  archerXs.forEach((x, i) => {
    add({
      side: "roman",
      type: "archers",
      infoKey: "archers",
      name: `Auxilia Archers ${i + 1}`,
      x, y: 1410,
      angle: -Math.PI / 2,
      cols: 20, rows: 7, maxMen: 140,
      width: 96, depth: 36,
      speed: 22, turnRate: 0.9,
      courage: 58, engageThreshold: 80,
      range: 290, attackPower: 0.45, defense: 0.45
    });
  });

  // 2) 16 Legionary Cohorts (16 x 480 = 7,680) — Triplex Acies squares
  // Front line (Hastati): 6 cohorts
  const frontXs = [1050, 1350, 1650, 1950, 2250, 2550];
  frontXs.forEach((x, i) => {
    add({
      side: "roman",
      type: "cohort",
      infoKey: "cohort",
      name: `Hastati Cohort ${i + 1}`,
      x, y: 1525,
      angle: -Math.PI / 2,
      cols: 24, rows: 20, maxMen: 480,
      width: 108, depth: 82,
      speed: 16, turnRate: 0.52,
      courage: 60, engageThreshold: 74,
      range: 85, attackPower: 1.0, defense: 1.05
    });
  });

  // Second line (Principes): 6 cohorts staggered in gaps
  const midXs = [920, 1270, 1620, 1980, 2330, 2680];
  midXs.forEach((x, i) => {
    add({
      side: "roman",
      type: "cohort",
      infoKey: "cohort",
      name: `Principes Cohort ${i + 1}`,
      x, y: 1665,
      angle: -Math.PI / 2,
      cols: 24, rows: 20, maxMen: 480,
      width: 108, depth: 82,
      speed: 16, turnRate: 0.52,
      courage: 63, engageThreshold: 73,
      range: 85, attackPower: 1.05, defense: 1.1
    });
  });

  // Third line (Triarii): 4 cohorts
  const rearXs = [1220, 1600, 2000, 2380];
  rearXs.forEach((x, i) => {
    add({
      side: "roman",
      type: "cohort",
      infoKey: "cohort",
      name: `Triarii Cohort ${i + 1}`,
      x, y: 1805,
      angle: -Math.PI / 2,
      cols: 24, rows: 20, maxMen: 480,
      width: 108, depth: 82,
      speed: 15.5, turnRate: 0.5,
      courage: 66, engageThreshold: 72,
      range: 80, attackPower: 1.1, defense: 1.15
    });
  });

  // 3) 4 Brave Veteran Cohorts (4 x 300 = 1,200) — including Legion Eagle
  const braveSpecs = [
    { name: "Eagle Primus Pilus", x: 1800, y: 1585, isEagle: true },
    { name: "Praetorian Braves I", x: 1480, y: 1740, isEagle: false },
    { name: "Praetorian Braves II", x: 2120, y: 1740, isEagle: false },
    { name: "First Spear Veterans", x: 1800, y: 1875, isEagle: false }
  ];
  braveSpecs.forEach((b) => {
    add({
      side: "roman",
      type: "brave",
      infoKey: "brave",
      name: b.name,
      isBrave: true,
      isEagle: b.isEagle,
      x: b.x, y: b.y,
      angle: -Math.PI / 2,
      cols: 20, rows: 15, maxMen: 300,
      width: 92, depth: 64,
      speed: 17.5, turnRate: 0.62,
      courage: b.isEagle ? 94 : 88,
      engageThreshold: 50,
      range: 90, attackPower: 1.35, defense: 1.25
    });
  });

  // 4) 4 Cavalry Alae (4 x 160 = 640) — 2 Left Flank, 2 Right Flank
  const cavSpecs = [
    { name: "Left Ala Cavalry I", x: 560, y: 1580 },
    { name: "Left Ala Cavalry II", x: 720, y: 1690 },
    { name: "Right Ala Cavalry I", x: 3040, y: 1580 },
    { name: "Right Ala Cavalry II", x: 2880, y: 1690 }
  ];
  cavSpecs.forEach((c) => {
    add({
      side: "roman",
      type: "cavalry",
      infoKey: "cavalry",
      name: c.name,
      x: c.x, y: c.y,
      angle: -Math.PI / 2,
      cols: 16, rows: 10, maxMen: 160,
      width: 98, depth: 56,
      speed: 42, turnRate: 1.15,
      courage: 72, engageThreshold: 64,
      range: 0, attackPower: 1.35, defense: 0.85
    });
  });

  // 5) 4 Mobile Leaders (Legates / Senior Centurions) — boost Courage & break hesitation
  const leaderSpecs = [
    { name: "Legate Marcus (Left)", x: 1180, y: 1605 },
    { name: "Centurion Titus (Center)", x: 1800, y: 1690 },
    { name: "Legate Cassius (Right)", x: 2420, y: 1605 },
    { name: "Tribune Lucius (Reserve)", x: 1800, y: 1965 }
  ];
  leaderSpecs.forEach((l) => {
    add({
      side: "roman",
      type: "leader",
      infoKey: "leader",
      name: l.name,
      isLeader: true,
      nonCombatCount: true,
      x: l.x, y: l.y,
      angle: -Math.PI / 2,
      cols: 1, rows: 1, maxMen: 1,
      hp: 100,
      width: 28, depth: 28,
      speed: 48, turnRate: 1.8,
      courage: 98, engageThreshold: 10,
      range: 0, attackPower: 0.3, defense: 1.6
    });
  });

  // =========================================================================
  // ENEMY ARMY: 10,000 COMBAT SOLDIERS + 3 ENEMY LEADERS
  // =========================================================================
  // 1) 4 Enemy Skirmisher Archers (4 x 130 = 520)
  const eArcherXs = [1150, 1580, 2020, 2450];
  eArcherXs.forEach((x, i) => {
    add({
      side: "enemy",
      type: "archers",
      infoKey: "enemy",
      name: `Enemy Skirmishers ${i + 1}`,
      x, y: isCannae ? 860 : 900,
      angle: Math.PI / 2,
      cols: 20, rows: 7, maxMen: 130,
      width: 96, depth: 36,
      speed: 21, turnRate: 0.85,
      courage: 56, engageThreshold: 78,
      range: 285, attackPower: 0.42, defense: 0.42
    });
  });

  // 2) 16 Enemy Heavy Infantry Squares (16 x 480 = 7,680)
  const eFrontXs = [1050, 1350, 1650, 1950, 2250, 2550];
  eFrontXs.forEach((x, i) => {
    const bowY = isCannae && (i === 2 || i === 3) ? 810 : 750;
    add({
      side: "enemy",
      type: "cohort",
      infoKey: "enemy",
      name: `Enemy Phalanx ${i + 1}`,
      x, y: bowY,
      angle: Math.PI / 2,
      cols: 24, rows: 20, maxMen: 480,
      width: 108, depth: 82,
      speed: 15.5, turnRate: 0.5,
      courage: 60, engageThreshold: 73,
      range: 70, attackPower: 0.96, defense: 1.0
    });
  });

  const eMidXs = [910, 1270, 1620, 1980, 2330, 2690];
  eMidXs.forEach((x, i) => {
    add({
      side: "enemy",
      type: "cohort",
      infoKey: "enemy",
      name: `Enemy Heavy Square ${i + 1}`,
      x, y: 605,
      angle: Math.PI / 2,
      cols: 24, rows: 20, maxMen: 480,
      width: 108, depth: 82,
      speed: 15.5, turnRate: 0.5,
      courage: 62, engageThreshold: 72,
      range: 70, attackPower: 0.98, defense: 1.02
    });
  });

  const eRearXs = [1220, 1600, 2000, 2380];
  eRearXs.forEach((x, i) => {
    add({
      side: "enemy",
      type: "cohort",
      infoKey: "enemy",
      name: `Enemy Reserve Block ${i + 1}`,
      x, y: 465,
      angle: Math.PI / 2,
      cols: 24, rows: 20, maxMen: 480,
      width: 108, depth: 82,
      speed: 15, turnRate: 0.48,
      courage: 65, engageThreshold: 71,
      range: 70, attackPower: 1.02, defense: 1.05
    });
  });

  // 3) 4 Enemy Elite Champion Squares (4 x 300 = 1,200)
  const eBraveSpecs = [
    { name: "Enemy Royal Guard", x: 1800, y: 690, isEagle: true },
    { name: "Enemy Champions I", x: isCannae ? 860 : 1460, y: 540, isEagle: false },
    { name: "Enemy Champions II", x: isCannae ? 2740 : 2140, y: 540, isEagle: false },
    { name: "Enemy Oathsworn", x: 1800, y: 410, isEagle: false }
  ];
  eBraveSpecs.forEach((b) => {
    add({
      side: "enemy",
      type: "brave",
      infoKey: "enemy",
      name: b.name,
      isBrave: true,
      isEagle: b.isEagle,
      x: b.x, y: b.y,
      angle: Math.PI / 2,
      cols: 20, rows: 15, maxMen: 300,
      width: 92, depth: 64,
      speed: 17, turnRate: 0.58,
      courage: 86, engageThreshold: 52,
      range: 75, attackPower: 1.25, defense: 1.18
    });
  });

  // 4) 4 Enemy Flank Cavalry (4 x 150 = 600)
  const eCavSpecs = [
    { name: "Enemy Left Horse I", x: 560, y: 740 },
    { name: "Enemy Left Horse II", x: 730, y: 620 },
    { name: "Enemy Right Horse I", x: 3040, y: 740 },
    { name: "Enemy Right Horse II", x: 2870, y: 620 }
  ];
  eCavSpecs.forEach((c) => {
    add({
      side: "enemy",
      type: "cavalry",
      infoKey: "enemy",
      name: c.name,
      x: c.x, y: c.y,
      angle: Math.PI / 2,
      cols: 15, rows: 10, maxMen: 150,
      width: 94, depth: 56,
      speed: 41, turnRate: 1.1,
      courage: 70, engageThreshold: 64,
      range: 0, attackPower: 1.28, defense: 0.82
    });
  });

  // 5) 3 Enemy Warlords
  [
    { name: "Enemy Commander", x: 1800, y: 580 },
    { name: "Enemy Flank Chief L", x: 1180, y: 680 },
    { name: "Enemy Flank Chief R", x: 2420, y: 680 }
  ].forEach((l) => {
    add({
      side: "enemy",
      type: "leader",
      infoKey: "enemy",
      name: l.name,
      isLeader: true,
      nonCombatCount: true,
      x: l.x, y: l.y,
      angle: Math.PI / 2,
      cols: 1, rows: 1, maxMen: 1,
      hp: 100,
      width: 28, depth: 28,
      speed: 45, turnRate: 1.7,
      courage: 95, engageThreshold: 15,
      range: 0, attackPower: 0.25, defense: 1.5
    });
  });

  return units;
}
