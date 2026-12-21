// Unit, scenario and info-card data for Roman Battle 3D
export const UNITS = {
  hastati:   {name:'Hastati',   short:'Hastati',  side:'rome',  kind:'inf', n:9, cols:3, sp:1.55, max:120, atk:12, melee:1.0, rdef:0.8, speed:4.0, radius:2.4, weapon:'gladius', shield:'scutum', helm:'helmet1', crest:true,
    desc:'Roman line infantry with a curved scutum shield and a short gladius sword.',
    pro:'Steady all-rounder. Holds the line and hits hard in melee.', con:'Slow to turn and weak to flank attacks from behind.'},
  triarii:   {name:'Triarii',   short:'Triarii',  side:'rome',  kind:'inf', n:9, cols:3, sp:1.5, max:110, atk:10, melee:0.8, rdef:0.7, speed:3.5, radius:2.4, weapon:'spear', shield:'scutum', helm:'helmet3', crest:true, antiCav:2.2, reach:0.6,
    desc:'Veteran Roman spearmen who plant long spears in a tight, stubborn block.',
    pro:'Shreds cavalry and takes less damage than anyone. Great anchor.', con:'Slow, and weaker damage against other infantry.'},
  equites:   {name:'Equites',   short:'Cavalry',  side:'rome',  kind:'cav', n:6, cols:3, sp:2.5, max:90, atk:11, melee:1.1, rdef:1.0, speed:8.0, radius:3.0, weapon:'gladius', shield:'scutum', helm:'helmet1', crest:true, horse:true, chargeDmg:26,
    desc:'Roman horsemen. Fast riders who punch through the enemy with a charge.',
    pro:'Fastest unit. A charge hits hard, knocks enemies back and reaches archers fast.', con:'Weak against spears and fragile once the charge is spent.'},
  sagittarii:{name:'Sagittarii',short:'Archers',  side:'rome',  kind:'arc', n:9, cols:3, sp:1.7, max:70, atk:3.5, melee:1.2, rdef:1.1, speed:4.4, radius:2.5, weapon:'bow', helm:'helmet2', ranged:true, range:26, rdps:3.2, volley:20, volleyRange:28,
    desc:'Archers who rain arrows on the enemy from behind your line.',
    pro:'Wears enemies down from a distance. Volley deals a big burst.', con:'Fragile in melee. Needs your infantry to protect them.'},
  onager:    {name:'Onager',    short:'Catapult', side:'rome',  kind:'art', n:1, cols:1, sp:2, max:50, atk:0, melee:1.4, rdef:1.3, speed:1.8, radius:2.2, ranged:true, range:36, rdps:0, shell:16, shellEvery:4.6, splash:5.5, volley:0, volleyRange:36,
    desc:'A Roman siege catapult that lobs heavy stones over great distance.',
    pro:'Longest range. Stones hurt every cohort in the blast area.', con:'Very slow and defenceless if enemies reach it.'},
  warband:   {name:'Warband',   short:'Warband',  side:'enemy', kind:'inf', n:9, cols:3, sp:1.8, max:100, atk:14, melee:1.25, rdef:1.2, speed:4.6, radius:2.5, weapon:'axe', shield:'celtic', helm:'helmet2', horns:true, tint:'warband', canCharge:true, chargeDmg:14,
    desc:'Wild barbarian axemen who rush in with no formation and big swings.',
    pro:'Against you: hits very hard and charges in fast.', con:'For you: loose armour, so they break to a flank or a volley.'},
  raiders:   {name:'Raiders',   short:'Raiders',  side:'enemy', kind:'inf', n:9, cols:3, sp:1.7, max:90, atk:10, melee:1.0, rdef:1.0, speed:4.3, radius:2.4, weapon:'spear', shield:'celtic', helm:'helmet3', tint:'raiders', antiCav:1.8,
    desc:'Barbarian spear fighters with round shields.',
    pro:'Against you: their spears are deadly to your cavalry.', con:'For you: average in melee. Hit them with infantry or arrows.'},
  riders:    {name:'Wolf Riders', short:'Riders', side:'enemy', kind:'cav', n:6, cols:3, sp:2.5, max:85, atk:11, melee:1.1, rdef:1.1, speed:8.2, radius:3.0, weapon:'sword_big', shield:'celtic', helm:'helmet2', horse:true, tint:'riders', canCharge:true, chargeDmg:20,
    desc:'Barbarian horse raiders who hunt your archers and catapults.',
    pro:'Against you: fast, they dive on your weakest cohorts.', con:'For you: spears and a Testudo stop them cold.'},
  hunters:   {name:'Hunters',   short:'Hunters',  side:'enemy', kind:'arc', n:9, cols:3, sp:1.9, max:60, atk:3, melee:1.3, rdef:1.2, speed:4.6, radius:2.5, weapon:'bow', helm:'helmet2', tint:'hunters', ranged:true, range:20, rdps:2.4,
    desc:'Barbarian bowmen who shoot from a distance.',
    pro:'Against you: arrows wear your line down.', con:'For you: weak up close. Charge them or use Testudo.'},
  rivals:    {name:'Rival Legion', short:'Rivals', side:'enemy', kind:'inf', n:9, cols:3, sp:1.55, max:130, atk:12.5, melee:1.0, rdef:0.8, speed:4.0, radius:2.4, weapon:'gladius', shield:'scutum', helm:'helmet1', crest:true, tint:'rivals',
    desc:'A rival Roman legion in black and violet, trained like yours.',
    pro:'Against you: disciplined and tough, no easy weak spot.', con:'For you: beat them with flanks and Rally. They fall to the rear.'}
};

export const ORDERS = {
  attack: {name:'Attack', desc:'Marches your cohort toward the enemy you tapped, or the nearest enemy, and fights.', pro:'Gets your cohort into the fight and keeps it on one target.', con:'Marching cohorts are easier to hit on a flank.'},
  testudo:{name:'Testudo', desc:'The cohort locks shields into a tortoise shell.', pro:'Takes far less damage from arrows and stones, and some from melee.', con:'Moves at half speed, hits weaker, and cannot throw volleys.'},
  volley: {name:'Volley', desc:'Throws pilum javelins, or loosens a storm of arrows if archers, at an enemy in range.', pro:'A burst of damage with no risk to you.', con:'Needs an enemy in range. It then waits to reload.'},
  charge: {name:'Charge', desc:'A fast run into the enemy that ends with a heavy crash.', pro:'Big impact damage and knock back. Cavalry crash hardest.', con:'Hits spears and Testudo badly. Waits long to reuse.'},
  rally:  {name:'Rally', desc:'Officers shout and wave the standard to steady the men.', pro:'Heals strength, restores morale, stops a rout.', con:'Long wait before you can use it again.'}
};

export const SCENARIOS = [
  {name:'Frontier Skirmish', blurb:'A few barbarian bands test the border.',
   you:[['hastati',-11,21],['hastati',0,21],['sagittarii',11,25]],
   foe:[['warband',-9,-15],['warband',5,-17],['raiders',-2,-24]]},
  {name:'Bridge Crossing', blurb:'A river splits the field. Wading is slow, the bridge is not.',
   river:{z:0,half:3.4,bridgeX:0,bridgeHalf:4.5},
   you:[['hastati',-12,22],['hastati',12,22],['triarii',0,26],['onager',-3,31]],
   foe:[['raiders',-10,-20],['raiders',10,-20],['warband',0,-24],['hunters',-4,-30]]},
  {name:'Barbarian Horde', blurb:'The tribes gather in force. Hold the line.',
   you:[['hastati',-14,22],['hastati',-4,22],['triarii',6,23],['equites',17,24],['sagittarii',-2,30],['onager',9,31]],
   foe:[['warband',-14,-18],['warband',-3,-19],['warband',8,-18],['raiders',-8,-26],['raiders',4,-27],['riders',-22,-24],['riders',20,-24],['hunters',0,-33]]},
  {name:'Rival Legion', blurb:'A rebel legion in black marches against you.',
   you:[['hastati',-14,22],['hastati',-5,22],['triarii',4,23],['triarii',13,23],['equites',-24,26],['equites',24,26],['sagittarii',-4,30],['onager',6,32]],
   foe:[['rivals',-14,-18],['rivals',-4,-18],['rivals',6,-18],['rivals',16,-19],['riders',-24,-24],['riders',26,-24],['hunters',-3,-30],['hunters',8,-31]]}
];

// Simple colourful vector pictures for the info cards and cohort cards (viewBox 64)
const S = (b)=>'<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">'+b+'</svg>';
const RED='#b3262d', GOLD='#e8b53a', BLUE='#3b8cff', GREEN='#3fbf6a', DARK='#2a2230', STEEL='#c9d1d9', WOOD='#8a5a2b';
const scutum=(c)=>'<rect x="14" y="8" width="30" height="46" rx="8" fill="'+c+'" stroke="'+GOLD+'" stroke-width="3"/><circle cx="29" cy="31" r="6" fill="'+GOLD+'"/><path d="M29 12v38M17 31h24" stroke="'+GOLD+'" stroke-width="1.5" opacity=".6"/>';
export const ICONS = {
  hastati: S(scutum(RED)+'<path d="M50 8l4 4-14 24-4-4z" fill="'+STEEL+'"/><rect x="34" y="34" width="8" height="4" rx="1" transform="rotate(-45 38 36)" fill="'+WOOD+'"/>'),
  triarii: S(scutum('#7a1e24')+'<path d="M52 4L40 52" stroke="'+WOOD+'" stroke-width="3"/><path d="M52 4l-3 10 6-2z" fill="'+STEEL+'"/>'),
  equites: S('<path d="M10 52c4-16 6-28 16-34l8-8 2 8 10 4c4 6 2 14-4 16l-4 14h-6l2-12-10-2-4 14z" fill="#8a5a2b"/><path d="M34 10l12-4-2 10z" fill="'+RED+'"/><circle cx="40" cy="22" r="1.8" fill="#111"/>'),
  sagittarii: S('<path d="M18 6c22 10 22 42 0 52" fill="none" stroke="'+WOOD+'" stroke-width="4"/><path d="M18 6v52" stroke="#ddd" stroke-width="1.5"/><path d="M10 32h44" stroke="'+STEEL+'" stroke-width="3"/><path d="M54 32l-9-6v12z" fill="'+STEEL+'"/>'),
  onager: S('<rect x="6" y="44" width="52" height="8" rx="3" fill="'+WOOD+'"/><circle cx="16" cy="54" r="6" fill="#5a3a1a"/><circle cx="48" cy="54" r="6" fill="#5a3a1a"/><path d="M20 44l12-32 6 3-8 29z" fill="#a9703a"/><circle cx="36" cy="10" r="6" fill="#777"/>'),
  warband: S('<path d="M14 54L44 8" stroke="'+WOOD+'" stroke-width="5"/><path d="M38 10c14-6 20 10 12 20-6-4-10-8-12-20z" fill="'+STEEL+'" stroke="#667" stroke-width="2"/>'),
  raiders: S('<circle cx="26" cy="38" r="18" fill="#6b4a2a" stroke="'+STEEL+'" stroke-width="3"/><circle cx="26" cy="38" r="5" fill="'+STEEL+'"/><path d="M52 4L36 50" stroke="'+WOOD+'" stroke-width="3"/><path d="M52 4l-3 10 6-2z" fill="'+STEEL+'"/>'),
  riders: S('<path d="M10 52c4-16 6-28 16-34l8-8 2 8 10 4c4 6 2 14-4 16l-4 14h-6l2-12-10-2-4 14z" fill="#3a3f44"/><path d="M34 10l12-4-2 10z" fill="#999"/><circle cx="40" cy="22" r="1.8" fill="#fff"/>'),
  hunters: S('<path d="M46 6c-22 10-22 42 0 52" fill="none" stroke="#6b4a2a" stroke-width="4"/><path d="M46 6v52" stroke="#ddd" stroke-width="1.5"/><path d="M10 32h44" stroke="#bbb" stroke-width="3"/><path d="M10 32l9-6v12z" fill="#bbb"/>'),
  rivals: S(scutum('#3a2a55')+'<path d="M50 8l4 4-14 24-4-4z" fill="'+STEEL+'"/>'),
  attack: S('<path d="M12 12l30 30M52 12L22 42" stroke="'+GOLD+'" stroke-width="5" stroke-linecap="round"/><path d="M10 54l10-10M54 54L44 44" stroke="#8a5a2b" stroke-width="5" stroke-linecap="round"/>'),
  testudo: S('<rect x="8" y="14" width="48" height="36" rx="8" fill="'+BLUE+'"/><path d="M8 26h48M8 38h48M24 14v36M40 14v36" stroke="#0d2a55" stroke-width="2.5"/>'),
  volley: S('<path d="M10 52L50 12M20 58L56 22M4 44L38 6" stroke="'+GOLD+'" stroke-width="3.5" stroke-linecap="round"/><path d="M50 12l-9 2 7 7zM56 22l-9 1 6 7zM38 6l-8 1 6 6z" fill="'+GOLD+'"/>'),
  charge: S('<path d="M8 14l22 18L8 50M30 14l22 18-22 18" fill="none" stroke="'+GOLD+'" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>'),
  rally: S('<path d="M26 8h12v18h18v12H38v18H26V38H8V26h18z" fill="'+GREEN+'"/>'),
  info: S('<circle cx="32" cy="32" r="24" fill="'+BLUE+'"/><rect x="29" y="28" width="6" height="18" rx="2" fill="#fff"/><circle cx="32" cy="20" r="3.6" fill="#fff"/>'),
  pause: S('<rect x="16" y="12" width="10" height="40" rx="3" fill="#eee"/><rect x="38" y="12" width="10" height="40" rx="3" fill="#eee"/>'),
  play: S('<path d="M18 10l36 22-36 22z" fill="#eee"/>'),
  sound: S('<path d="M8 24h12l16-12v40L20 40H8z" fill="#eee"/><path d="M44 22c6 6 6 14 0 20M50 14c10 10 10 26 0 36" fill="none" stroke="#eee" stroke-width="4" stroke-linecap="round"/>'),
  mute: S('<path d="M8 24h12l16-12v40L20 40H8z" fill="#eee"/><path d="M44 24l14 16M58 24L44 40" stroke="#e66" stroke-width="4" stroke-linecap="round"/>'),
  view: S('<path d="M4 32C14 16 50 16 60 32 50 48 14 48 4 32z" fill="none" stroke="#eee" stroke-width="4"/><circle cx="32" cy="32" r="8" fill="#eee"/>'),
  speaker: S('<path d="M8 24h12l16-12v40L20 40H8z" fill="#fff"/><path d="M44 22c6 6 6 14 0 20M50 14c10 10 10 26 0 36" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>')
};
