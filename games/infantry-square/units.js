// Infantry Square r3 — 5 Army HQ Unit Types, 15 Squads/Side Roster & Instanced Geometry Builder
import { TROOPER_DEFAULT, buildMerged } from './trooper.js?v=r5';

// 5 distinct Army HQ unit types (matching Army HQ templates: Rifle, Heavy, Sniper, Scout, Rocket)
export const UNIT_TYPES = {
  rifle: {
    id: 'rifle',
    label: 'Rifle',
    short: 'RF',
    count: 6, // 3x2 squad
    slots: [[-1.1, -0.6], [0, -0.6], [1.1, -0.6], [-1.1, 0.6], [0, 0.6], [1.1, 0.6]],
    hp: 100,
    speed: 4.3,
    range: 14.5,
    fireRate: 1.05,
    dmg: 14,
    accuracy: 0.56,
    capRate: 1.0,
    splash: 0,
    boltScale: 1.0,
    scale: 1.0,
    ringR: 2.35,
    st: { ...TROOPER_DEFAULT, helm: 0, armor: 0, pads: 1, weapon: 0, extra: 0, gadget: 0 },
  },
  heavy: {
    id: 'heavy',
    label: 'Heavy',
    short: 'HV',
    count: 4, // 2x2 squad
    slots: [[-0.85, -0.7], [0.85, -0.7], [-0.85, 0.7], [0.85, 0.7]],
    hp: 185,
    speed: 3.3,
    range: 15.5,
    fireRate: 0.52, // rapid chaingun bursts
    dmg: 13,
    accuracy: 0.50,
    capRate: 1.0,
    splash: 0,
    boltScale: 1.15,
    scale: 1.14,
    ringR: 2.15,
    st: { ...TROOPER_DEFAULT, helm: 1, armor: 1, pads: 2, weapon: 4, extra: 0, gadget: 0 },
  },
  sniper: {
    id: 'sniper',
    label: 'Sniper',
    short: 'SN',
    count: 3, // wedge
    slots: [[0, -0.8], [-1.15, 0.55], [1.15, 0.55]],
    hp: 85,
    speed: 4.1,
    range: 25.0,
    fireRate: 2.05,
    dmg: 44,
    accuracy: 0.78,
    capRate: 0.85,
    splash: 0,
    boltScale: 1.35,
    scale: 0.98,
    ringR: 2.05,
    st: { ...TROOPER_DEFAULT, helm: 4, armor: 0, pads: 0, weapon: 2, extra: 2, gadget: 0 },
  },
  scout: {
    id: 'scout',
    label: 'Scout',
    short: 'SC',
    count: 4, // diamond
    slots: [[0, -0.95], [-1.0, 0], [1.0, 0], [0, 0.95]],
    hp: 90,
    speed: 6.4,
    range: 11.0,
    fireRate: 0.85,
    dmg: 13,
    accuracy: 0.54,
    capRate: 1.45, // fast flag cappers!
    splash: 0,
    boltScale: 0.88,
    scale: 0.94,
    ringR: 2.05,
    st: { ...TROOPER_DEFAULT, helm: 3, armor: 0, pads: 0, weapon: 3, extra: 0, gadget: 3 },
  },
  rocket: {
    id: 'rocket',
    label: 'Rocket',
    short: 'RK',
    count: 3, // line
    slots: [[-1.15, 0], [0, -0.45], [1.15, 0]],
    hp: 135,
    speed: 3.55,
    range: 18.5,
    fireRate: 2.55,
    dmg: 38,
    accuracy: 0.64,
    capRate: 0.9,
    splash: 3.4, // AoE explosion + halves cover bonus
    boltScale: 2.1,
    scale: 1.08,
    ringR: 2.15,
    st: { ...TROOPER_DEFAULT, helm: 2, armor: 1, pads: 2, weapon: 1, extra: 1, gadget: 0 },
  },
};

export const UNIT_TYPE_KEYS = ['rifle', 'heavy', 'sniper', 'scout', 'rocket'];

// 15 squads per side (5 Rifle, 3 Heavy, 2 Sniper, 3 Scout, 2 Rocket = 66 soldiers per side, 132 total)
// Deployed across West, Center, and East lanes near each team's flag (mirrored for Red)
export const ARMY_ROSTER = [
  // Center Vanguard (5 squads)
  { type: 'rifle',  x:  -6, z: 46, lane: 'center' },
  { type: 'rifle',  x:   6, z: 46, lane: 'center' },
  { type: 'heavy',  x:   0, z: 49, lane: 'center' },
  { type: 'rocket', x:  -9, z: 54, lane: 'center' },
  { type: 'sniper', x:  12, z: 54, lane: 'center' },
  // West Wing (4 squads)
  { type: 'scout',  x: -43, z: 44, lane: 'west' },
  { type: 'rifle',  x: -38, z: 50, lane: 'west' },
  { type: 'heavy',  x: -46, z: 53, lane: 'west' },
  { type: 'sniper', x: -50, z: 58, lane: 'west' },
  // East Wing (4 squads)
  { type: 'scout',  x:  43, z: 44, lane: 'east' },
  { type: 'rifle',  x:  38, z: 50, lane: 'east' },
  { type: 'heavy',  x:  46, z: 53, lane: 'east' },
  { type: 'scout',  x:  50, z: 58, lane: 'east' },
  // Flag Guard Reserve (2 squads)
  { type: 'rifle',  x:  -6, z: 62, lane: 'guard' },
  { type: 'rocket', x:   6, z: 62, lane: 'guard' },
];

export function buildAllUnitGeometries() {
  const out = {};
  for (const key of UNIT_TYPE_KEYS) {
    out[key] = buildMerged(UNIT_TYPES[key].st);
  }
  return out;
}
