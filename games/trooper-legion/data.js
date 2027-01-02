// Trooper Legion — original factions, 8 unit classes, terrain, rules, and tap-to-learn cards.
export const BUDGET = 1000;
export const MAX_UNITS = 14;
export const GRID_W = 12;
export const GRID_H = 16;

export const FACTIONS = {
  legion: {
    id: 'legion',
    name: 'Trooper Legion',
    short: 'Legion',
    desc: 'Armored elite soldiers and heavy walkers built for tight squad tactics.',
    forYou: 'Steady accuracy, tough white-plate armor, and strong team buffs.',
    againstYou: 'Hard to break when grouped around their Field Captain.',
  },
  host: {
    id: 'host',
    name: 'Droid Host',
    short: 'Droid Host',
    desc: 'Relentless mechanical legions backed by spider walkers and hovertanks.',
    forYou: 'Sharp precision frames, fast striders, and heavy siege firepower.',
    againstYou: 'Dangerous if allowed to flank with Tri-Striders and Siege Tanks.',
  },
};

export const UNIT_CLASSES = [
  {
    id: 'cmd',
    role: 'Commander',
    shortLabel: 'Commander',
    cost: 150,
    min: 1,
    max: 1,
    hp: 110,
    move: 4,
    range: 5,
    damage: 32,
    acc: 82,
    vehicle: false,
    special: {
      id: 'rally',
      name: 'Rally',
      cd: 3,
      target: 'self',
      radius: 3,
      heal: 25,
      accBuff: 15,
      desc: 'Heals allies within 3 tiles for 25 HP and gives +15% hit chance this turn.',
    },
    names: { legion: 'Field Captain', host: 'Tactical Core' },
    desc: {
      legion: 'Your armored field leader who rallies nearby troops.',
      host: 'Your golden command chassis that coordinates the droid host.',
    },
    forYou: 'Heals and boosts nearby allies. Keep safe in cover!',
    againstYou: 'Defeating the enemy Commander wins the battle right away.',
  },
  {
    id: 'inf',
    role: 'Infantry',
    shortLabel: 'Infantry',
    cost: 60,
    min: 4,
    max: 10,
    hp: 65,
    move: 4,
    range: 5,
    damage: 24,
    acc: 75,
    vehicle: false,
    special: {
      id: 'focus',
      name: 'Focus Fire',
      cd: 2,
      target: 'enemy',
      bonusAcc: 20,
      bonusDmg: 6,
      desc: 'Careful burst with +20% hit chance and +6 damage.',
    },
    names: { legion: 'Line Trooper', host: 'Frame Droid' },
    desc: {
      legion: 'Standard armored rifleman forming the core of your force.',
      host: 'Slim skeletal infantry droid armed with a long laser carbine.',
    },
    forYou: 'Cheap, flexible, and reliable from cover. You must bring at least 4.',
    againstYou: 'Dangerous in groups when they focus fire on one target.',
  },
  {
    id: 'hvy',
    role: 'Heavy Gunner',
    shortLabel: 'Heavy',
    cost: 110,
    min: 0,
    max: 4,
    hp: 100,
    move: 3,
    range: 5,
    damage: 36,
    acc: 70,
    vehicle: false,
    special: {
      id: 'suppress',
      name: 'Suppress',
      cd: 2,
      target: 'enemy',
      dmg: 26,
      desc: 'Heavy volley that deals 26 damage and slows the target next turn.',
    },
    names: { legion: 'Rotary Gunner', host: 'Iron Bruiser' },
    desc: {
      legion: 'Heavy armored trooper carrying a spinning rotary cannon.',
      host: 'Broad metallic assault droid with twin wrist blasters.',
    },
    forYou: 'Soaks up hits and pins enemies down with Suppress.',
    againstYou: 'Tough armor and can slow your flankers.',
  },
  {
    id: 'snp',
    role: 'Sniper',
    shortLabel: 'Sniper',
    cost: 110,
    min: 0,
    max: 3,
    hp: 55,
    move: 4,
    range: 8,
    damage: 44,
    acc: 88,
    vehicle: false,
    special: {
      id: 'pierce',
      name: 'Pierce Shot',
      cd: 3,
      target: 'enemy',
      ignoreCover: true,
      bonusDmg: 10,
      desc: 'Precision bolt that ignores cover and deals +10 damage.',
    },
    names: { legion: 'Marksman', host: 'Seeker Droid' },
    desc: {
      legion: 'Long-range recon specialist with a high-power rifle.',
      host: 'Lean hunter frame with a glowing optic and sniper lance.',
    },
    forYou: 'Hits from far away and ignores cover with Pierce Shot.',
    againstYou: 'Picks off exposed units fast, but has low health if flanked.',
  },
  {
    id: 'rkt',
    role: 'Anti-Armor',
    shortLabel: 'Rocket',
    cost: 120,
    min: 0,
    max: 3,
    hp: 75,
    move: 3,
    range: 6,
    damage: 40,
    acc: 74,
    vehicle: false,
    antiVehicle: 1.5,
    special: {
      id: 'salvo',
      name: 'Blast Salvo',
      cd: 3,
      target: 'enemy',
      splash: 1,
      dmg: 34,
      desc: 'Explosive rocket hitting the target and adjacent enemies (bonus vs vehicles).',
    },
    names: { legion: 'Rocket Trooper', host: 'Launcher Droid' },
    desc: {
      legion: 'Anti-armor trooper armed with a shoulder missile tube.',
      host: 'Sturdy droid carrying twin shoulder missile pods.',
    },
    forYou: 'Deals 1.5x damage to walkers and tanks, plus splash blasts.',
    againstYou: 'Shreds vehicles and punishes bunched-up squads.',
  },
  {
    id: 'med',
    role: 'Medic / Repair',
    shortLabel: 'Medic',
    cost: 90,
    min: 0,
    max: 3,
    hp: 70,
    move: 4,
    range: 4,
    damage: 16,
    acc: 72,
    vehicle: false,
    special: {
      id: 'heal',
      name: 'Patch Up',
      cd: 1,
      target: 'ally',
      range: 3,
      heal: 45,
      desc: 'Restores 45 HP to an allied unit within 3 tiles.',
    },
    names: { legion: 'Field Medic', host: 'Repair Drone' },
    desc: {
      legion: 'Support trooper equipped with rapid field-med gear.',
      host: 'Hovering utility drone with glowing weld-repair arms.',
    },
    forYou: 'Keeps your Commander and tanks alive with +45 HP heals.',
    againstYou: 'Extends enemy fights if you leave it unharmed.',
  },
  {
    id: 'wlk',
    role: 'Light Walker',
    shortLabel: 'Walker',
    cost: 160,
    min: 0,
    max: 3,
    hp: 135,
    move: 6,
    range: 5,
    damage: 38,
    acc: 78,
    vehicle: true,
    special: {
      id: 'overdrive',
      name: 'Overdrive',
      cd: 3,
      target: 'self',
      extraMove: 3,
      desc: 'Refreshes movement with +3 tiles so you can flank and still fire.',
    },
    names: { legion: 'Scout Walker', host: 'Tri-Strider' },
    desc: {
      legion: 'Fast two-legged open-cockpit walker with twin nose blasters.',
      host: 'Agile three-legged spider walker with a central laser dome.',
    },
    forYou: 'Fastest unit on the field—great for flanking behind cover.',
    againstYou: 'Can rush your backline, but takes extra damage from Rockets.',
  },
  {
    id: 'tnk',
    role: 'Heavy Tank',
    shortLabel: 'Heavy Tank',
    cost: 240,
    min: 0,
    max: 2,
    hp: 210,
    move: 3,
    range: 7,
    damage: 56,
    acc: 76,
    vehicle: true,
    special: {
      id: 'siege',
      name: 'Siege Shell',
      cd: 3,
      target: 'enemy',
      splash: 1,
      dmg: 52,
      splashDmg: 28,
      desc: 'Fires a heavy shell for 52 damage plus 28 splash to adjacent foes.',
    },
    names: { legion: 'Assault Walker', host: 'Siege Hovertank' },
    desc: {
      legion: 'Six-legged armored juggernaut with a heavy top cannon.',
      host: 'Curved armored hovertank armed with a high-velocity turret.',
    },
    forYou: 'Massive armor and long-range cannon that breaks enemy lines.',
    againstYou: 'Slow but lethal—hit it with Rockets or flank around pillars.',
  },
];

export const CLASS_BY_ID = Object.fromEntries(UNIT_CLASSES.map(c => [c.id, c]));

export const TERRAIN = {
  open: {
    id: 'open',
    name: 'Mesa Sand',
    short: 'Open',
    passable: true,
    blocksLoS: false,
    cover: 0,
    highGround: false,
    desc: 'Flat sandstone ground with clear sightlines.',
    forYou: 'Easy to cross at full movement speed.',
    againstYou: 'Offers no cover from enemy blaster fire.',
  },
  half: {
    id: 'half',
    name: 'Low Cover',
    short: 'Half Cover',
    passable: true,
    blocksLoS: false,
    cover: 20,
    highGround: false,
    desc: 'Low rock ridge and barricade that shields troops standing here.',
    forYou: 'Reduces enemy hit chance against you by 20%.',
    againstYou: 'Enemies standing here are 20% harder to hit.',
  },
  full: {
    id: 'full',
    name: 'Mesa Pillar',
    short: 'Full Cover',
    passable: false,
    blocksLoS: true,
    cover: 35,
    highGround: false,
    desc: 'Tall sandstone pillar that blocks shots and shields adjacent troops.',
    forYou: 'Stand directly behind it from enemies for -35% incoming hit chance.',
    againstYou: 'Blocks your line of sight and protects enemies behind it.',
  },
  high: {
    id: 'high',
    name: 'High Ground',
    short: 'High Ground',
    passable: true,
    blocksLoS: false,
    cover: 0,
    highGround: true,
    desc: 'Elevated rock plateau overlooking the valley floor.',
    forYou: 'Gives +15% hit chance when firing at units on lower ground.',
    againstYou: 'Enemies up here get +15% accuracy against your lower troops.',
  },
};

export function emptyRoster() {
  const r = {};
  for (const c of UNIT_CLASSES) r[c.id] = 0;
  return r;
}

export function starterRoster() {
  const r = emptyRoster();
  r.cmd = 1;
  r.inf = 4;
  return r;
}

export function rosterCost(roster) {
  let total = 0;
  for (const c of UNIT_CLASSES) total += (roster[c.id] | 0) * c.cost;
  return total;
}

export function rosterCount(roster) {
  let n = 0;
  for (const c of UNIT_CLASSES) n += (roster[c.id] | 0);
  return n;
}

export function validateRoster(roster) {
  const errors = [];
  const cost = rosterCost(roster);
  const count = rosterCount(roster);
  if (cost > BUDGET) errors.push(`Over budget (${cost}/${BUDGET} pts)`);
  if (count > MAX_UNITS) errors.push(`Max ${MAX_UNITS} units`);
  for (const c of UNIT_CLASSES) {
    const n = roster[c.id] | 0;
    if (n < c.min) {
      errors.push(c.min === 1 && c.max === 1 ? `Need 1 ${c.role}` : `Need at least ${c.min} ${c.role}`);
    }
    if (n > c.max) errors.push(`Max ${c.max} ${c.role}`);
  }
  return { ok: errors.length === 0, errors, cost, left: BUDGET - cost, count };
}

export function unitIconSvg(classId, color = '#60a5fa') {
  const s = (inner) => `<svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
  switch (classId) {
    case 'cmd':
      return s(`<polygon points="18,4 21,11 29,11 23,16 25,23 18,19 11,23 13,16 7,11 15,11" fill="#f59e0b" stroke="#fff" stroke-width="1.5"/><rect x="11" y="25" width="14" height="6" rx="2" fill="${color}"/>`);
    case 'inf':
      return s(`<circle cx="18" cy="11" r="6" fill="#e2e8f0" stroke="${color}" stroke-width="2"/><rect x="13" y="9" width="10" height="3" rx="1" fill="#0f172a"/><path d="M10 30 L12 19 H24 L26 30 Z" fill="${color}"/><rect x="23" y="18" width="9" height="3" rx="1" fill="#94a3b8"/>`);
    case 'hvy':
      return s(`<rect x="10" y="7" width="16" height="9" rx="3" fill="#e2e8f0" stroke="${color}" stroke-width="2"/><rect x="7" y="17" width="22" height="13" rx="3" fill="${color}"/><rect x="22" y="20" width="11" height="5" rx="1.5" fill="#cbd5e1"/>`);
    case 'snp':
      return s(`<circle cx="18" cy="18" r="11" stroke="${color}" stroke-width="2.2"/><circle cx="18" cy="18" r="4" fill="#ef4444"/><line x1="18" y1="3" x2="18" y2="11" stroke="#fff" stroke-width="2"/><line x1="18" y1="25" x2="18" y2="33" stroke="#fff" stroke-width="2"/><line x1="3" y1="18" x2="11" y2="18" stroke="#fff" stroke-width="2"/><line x1="25" y1="18" x2="33" y2="18" stroke="#fff" stroke-width="2"/>`);
    case 'rkt':
      return s(`<path d="M9 27 L25 11 L29 7 L25 15 L13 27 Z" fill="#f59e0b" stroke="#fff" stroke-width="1.5"/><circle cx="11" cy="25" r="4" fill="#ef4444"/><path d="M16 11 L25 11 L25 20" stroke="${color}" stroke-width="2.5" stroke-linecap="round"/>`);
    case 'med':
      return s(`<rect x="7" y="7" width="22" height="22" rx="5" fill="#14532d" stroke="#22c55e" stroke-width="2"/><rect x="15" y="11" width="6" height="14" rx="1" fill="#22c55e"/><rect x="11" y="15" width="14" height="6" rx="1" fill="#22c55e"/>`);
    case 'wlk':
      return s(`<rect x="12" y="8" width="12" height="10" rx="2" fill="${color}" stroke="#e2e8f0" stroke-width="1.5"/><line x1="14" y1="18" x2="10" y2="30" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round"/><line x1="22" y1="18" x2="26" y2="30" stroke="#cbd5e1" stroke-width="3" stroke-linecap="round"/><rect x="23" y="11" width="8" height="3" fill="#f59e0b"/>`);
    case 'tnk':
      return s(`<rect x="5" y="18" width="26" height="10" rx="4" fill="${color}" stroke="#e2e8f0" stroke-width="1.5"/><rect x="11" y="11" width="14" height="8" rx="2" fill="#94a3b8"/><rect x="23" y="13" width="10" height="3.5" rx="1" fill="#f59e0b"/>`);
    default:
      return s(`<circle cx="18" cy="18" r="10" fill="${color}"/>`);
  }
}

export function terrainIconSvg(tId) {
  const s = (inner) => `<svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
  if (tId === 'half') return s(`<rect x="5" y="20" width="26" height="9" rx="2" fill="#b45309" stroke="#fbbf24" stroke-width="2"/><path d="M10 20 L14 14 H22 L26 20" fill="#d97706"/>`);
  if (tId === 'full') return s(`<rect x="9" y="6" width="18" height="24" rx="3" fill="#9a3412" stroke="#fdba74" stroke-width="2"/><line x1="14" y1="12" x2="22" y2="12" stroke="#fed7aa" stroke-width="2"/>`);
  if (tId === 'high') return s(`<polygon points="4,28 11,12 25,12 32,28" fill="#ca8a04" stroke="#fef08a" stroke-width="2"/><polygon points="18,6 22,11 14,11" fill="#22c55e"/>`);
  return s(`<rect x="5" y="14" width="26" height="12" rx="2" fill="#d97706" opacity="0.6" stroke="#fde68a" stroke-width="1.5"/>`);
}
