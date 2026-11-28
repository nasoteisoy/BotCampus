// Game data: hunters, creatures (ghosts and monsters), levels, containment pads and the depot shop.
// Money comes only from creatures: catch one and its value goes straight into the team bag; cash the bag in at a pad.
// A run is a chain of separate haunted buildings. Each level: a quiet stretch at the van with no creatures, then they turn up and hide,
// danger ramps up the longer you stay; fill every pad, get back to the van, shop, next level.
export const HUNTERS = [
  { id: 'ivy',   name: 'Ivy',   color: 0xff5a6e, css: '#ff5a6e', ability: 'strobe',  abilityName: 'Strobe',     cd: 14,
    short: 'Flash stuns every creature near you',     long: 'A huge camera flash. Every creature within 10 m is stunned at once, even big ones. Great before a team suck.' },
  { id: 'moss',  name: 'Moss',  color: 0x56d87e, css: '#56d87e', ability: 'turbo',   abilityName: 'Turbo suck', cd: 16,
    short: 'Vacuum ×2.5 and counts as two hunters', long: 'For 6 seconds your vacuum pulls 2.5× harder and counts as two hunters, so you can bag a big horned ghost or a Brute alone.' },
  { id: 'juno',  name: 'Juno',  color: 0x52a8ff, css: '#52a8ff', ability: 'ward',    abilityName: 'Ward',       cd: 18,
    short: 'Bubble that creatures cannot enter',      long: 'Drops a glowing bubble for 8 seconds. Creatures are pushed out and cannot hit anyone inside. Good for cashing in at a pad with creatures close.' },
  { id: 'bram',  name: 'Bram',  color: 0xffa63d, css: '#ffa63d', ability: 'mend',    abilityName: 'Mend',       cd: 15,
    short: 'Heal and revive friends near you',      long: 'Every hunter within 6 m gets full hearts, and a fallen friend whose head is within 4 m stands right back up.' },
  { id: 'pip',   name: 'Pip',   color: 0xffd84a, css: '#ffd84a', ability: 'lantern', abilityName: 'Lantern',    cd: 14,
    short: 'Show all creatures through walls', long: 'For 8 seconds the whole team sees every creature through walls, plus a trail to the next pad (or the van).' },
  { id: 'ozzie', name: 'Ozzie', color: 0xc77dff, css: '#c77dff', ability: 'dash',    abilityName: 'Dash',       cd: 8,
    short: 'Burst forward, then run fast',          long: 'A quick burst forward, then 5 seconds of extra speed. Great for reaching a pad before things close in.' },
];

// Every creature you can bag. ground: walks on the floor (monsters) instead of floating (ghosts).
// bounty: what it adds to the team bag when caught.
export const GHOSTS = {
  wisp:  { name: 'Wisp',         hp: 1,   need: 1, speed: 2.6, size: 0.55, bounty: 25,  color: 0x7fe9ff, dmg: 0, jar: 'jar', shy: true },
  puff:  { name: 'Puff',         hp: 1.6, need: 1, speed: 2.0, size: 0.8,  bounty: 40,  color: 0xb98cff, dmg: 0, jar: 'jar', shy: true },
  imp:   { name: 'Snatch imp',   hp: 1.2, need: 1, speed: 3.1, size: 0.6,  bounty: 45,  color: 0xff7a3d, dmg: 1, jar: 'jar', ground: true },
  blob:  { name: 'Jelly blob',   hp: 2.2, need: 1, speed: 1.5, size: 0.95, bounty: 65,  color: 0x6fe05a, dmg: 1, jar: 'bigjar', ground: true },
  horn:  { name: 'Horned ghost', hp: 3,   need: 2, speed: 1.6, size: 1.15, bounty: 120, color: 0xff7fb0, dmg: 1, jar: 'crate' },
  brute: { name: 'Bellhop brute', hp: 3.2, need: 2, speed: 1.35, size: 1.4, bounty: 160, color: 0x6c7bff, dmg: 1, jar: 'crate', ground: true },
  gold:  { name: 'Gold ghost',   hp: 1.6, need: 1, speed: 3.2, size: 0.7,  bounty: 180, color: 0xffd34d, dmg: 0, jar: 'jar', shy: true },
  boss:  { name: 'The Night Manager', hp: 3, need: 2, speed: 1.5, size: 2.2, bounty: 400, color: 0x7dffb2, dmg: 1, jar: 'crate' },
};

export const GHOST_ORDER = ['wisp', 'puff', 'imp', 'blob', 'horn', 'brute', 'gold', 'boss'];
// short Ghost Guide copy: danger, how to catch, one-line flavour. Keep it light.
export const GUIDE = {
  wisp:  { danger: 'Safe',  blurb: 'A tiny blue spark. An easy first catch.', catch: 'Shine until you see stars, then hold Suck. It only runs away — it never hits.' },
  puff:  { danger: 'Safe',  blurb: 'A soft floating puff. Shy, not mean.', catch: 'Shine until you see stars, then hold Suck. Harmless, a bit tougher than a Wisp.' },
  imp:   { danger: 'Hits',  blurb: 'A quick floor runner that swipes when it gets close.', catch: 'Shine until stars, then Suck. When it crouches and shakes, step aside.' },
  blob:  { danger: 'Hits',  blurb: 'A slow jelly that slams if you linger.', catch: 'Shine until stars, then Suck. When it swells up, get out of the way.' },
  horn:  { danger: 'Tough', blurb: 'A big horned ghost. It hits back, and one vacuum is not enough.', catch: 'Shine until dizzy, then two hunters must Suck at once (or Moss with Turbo suck).' },
  brute: { danger: 'Tough', blurb: 'A heavy floor bruiser. Slow, hard, and it punches.', catch: 'Shine until dizzy, then two hunters must Suck at once. When it lifts its fists, sidestep.' },
  gold:  { danger: 'Safe',  blurb: 'A rare golden runner. Fast, shy, and worth chasing.', catch: 'Shine until stars, then Suck. It never hits — just do not let it get away.' },
  boss:  { danger: 'Boss',  blurb: 'Waits on the last level. Hits hard and pays huge.', catch: 'Shine until dizzy, then two hunters must Suck at once. It puffs up red before it strikes.' },
};

// Loose items in the world. Only a fallen hunter's head is used now (kept as a table so snapshot indexes stay stable).
export const LOOT = {
  jar:    { name: 'Capture jar',   crack: 1.0, weight: 1,   r: 0.26 },
  bigjar: { name: 'Big jar',       crack: 0.8, weight: 1.5, r: 0.34 },
  crate:  { name: 'Monster crate', crack: 0.6, weight: 3,   r: 0.5 },
  head:   { name: 'Head',          crack: 0,   weight: 1,   r: 0.24 }, // a fallen hunter's head: stand by it to bring them back
};

// Each level is its own building with its own palette. Colours follow a low-key, warm, grimy look.
export const LEVEL_THEMES = {
  manor:   { name: 'Hollow Manor',     floorA: 0x2e2018, floorB: 0x3a2a1e, wall: 0x6b5a3e, wainscot: 0x3d2416, trim: 0x22140c, ceiling: 0x1c1410, rug: 0x5a1a11, lamp: 0xffb060, fog: 0x0a0707 },
  hotel:   { name: 'Night Hotel',      floorA: 0x3a1512, floorB: 0x2a100e, wall: 0x6e5a36, wainscot: 0x4a2a1a, trim: 0x261410, ceiling: 0x1d1310, rug: 0x7a2418, lamp: 0xffa050, fog: 0x0b0706 },
  academy: { name: 'Old Academy',      floorA: 0x34302a, floorB: 0x24221e, wall: 0x5a6058, wainscot: 0x3a3226, trim: 0x1e1a14, ceiling: 0x181816, rug: 0x3a4a3e, lamp: 0xffd890, fog: 0x080808 },
  station: { name: 'Cold Pump Station', floorA: 0x2a2e2e, floorB: 0x1e2222, wall: 0x50605e, wainscot: 0x2e3634, trim: 0x161a1a, ceiling: 0x121414, rug: 0x574d28, lamp: 0xc8e0ff, fog: 0x060808 },
};
export const THEME_ORDER = ['manor', 'hotel', 'academy', 'station'];

export const TOWER_SIZES = [4, 7, 10]; // levels per run

// R.E.P.O.-like pacing, scaled to shorter play: creatures sleep at the start, wake on a timer that shrinks each level
// the quiet stretch at the start of each level: no creatures at all, then they turn up one by one
export function quietFor(n) { return Math.max(20, 50 - 5 * (n - 1)); }
export function idleTimeFor(n) { return [0, 75, 60, 45, 32, 24, 18, 14, 10, 8, 6][Math.min(10, n)]; }
export function padsFor(n) { return n <= 1 ? 1 : n <= 4 ? 2 : 3; }
// quota = 70% of the money spawned on the map x a curve that starts easy and tightens
export function quotaCurve(n) { return Math.min(1, 0.45 + 0.06 * (n - 1)); }

export const SHOP = [
  { id: 'heal',   name: 'Snack pack',   icon: 'heart', base: 60,  step: 0,   max: 99, desc: 'Every hunter back to full hearts.' },
  { id: 'tank',   name: 'Bigger tank',  icon: 'vac',   base: 120, step: 80,  max: 4,  desc: 'Vacuums pull 25% harder for the rest of the run.' },
  { id: 'beam',   name: 'Long beam',    icon: 'beam',  base: 100, step: 70,  max: 3,  desc: 'Flashlights reach 2 m farther and stun faster.' },
  { id: 'shoes',  name: 'Sneakers',     icon: 'shoe',  base: 90,  step: 60,  max: 3,  desc: 'Everyone walks 10% faster.' },
  { id: 'pad',    name: 'Lucky charm',  icon: 'coin',  base: 110, step: 80,  max: 3,  desc: 'Every creature you catch pays 10% more.' },
  { id: 'lamp',   name: 'Bright lamp',  icon: 'star',  base: 90,  step: 70,  max: 3,  desc: 'Headlamps light farther into the dark.' },
  { id: 'cool',   name: 'Quick charge', icon: 'bolt',  base: 100, step: 80,  max: 3,  desc: 'Abilities recharge 20% faster.' },
];

export const T = {
  roomSize: 8, wallH: 3.2, wallT: 0.3, doorW: 2.2, doorH: 2.5,
  eye: 1.55, playerR: 0.35, walk: 4.2, gravity: 18, jumpV: 5.6,
  maxHearts: 3, reviveTime: 2.5, reviveRange: 1.8,
  lightRange: 10, lightCone: 0.32, stunRate: 1.6, stunTime: 3.2,
  suckRange: 7.5, suckCone: 0.42, suckPower: 0.75,
  grabRange: 3.0, holdDist: 1.5,
  breakSpeed: 4.6, lootGravity: 12,
  shopTime: 45, liftTime: 3.5,
  wakeRange: 5.5, padSize: 2.6, extractTime: 3.2,
  sprintMul: 1.55, stamTime: 3, stamRegen: 2.2, stamWait: 0.7, stamRestart: 0.25, sprintFovKick: 4,
  // stickMag is thumb distance / stick-base radius; 1 = the stick rim, sprintRing (~1.5) is a larger outer circle
  sprintRing: 1.5, useRange: 2.1,
  // visual headlamp: wide cone, soft edge; distance/decay stay put so it does not reach farther
  flashAngle: 0.75, flashPenumbra: 0.85, flashDistance: 20, flashDecay: 1.2,
};

export function shopPrice(item, owned) { return item.base + item.step * owned; }
