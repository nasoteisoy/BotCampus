(function (global) {
  "use strict";

  // All 9 Squad Commands (shared across every unit type; unit profiles tune effectiveness)
  const ACTION_ORDER = [
    "move",
    "recon",
    "hold",
    "smoke",
    "fallback",
    "ambush",
    "overwatch",
    "suppress",
    "assault"
  ];

  const ACTION_DEFS = {
    move: {
      id: "move",
      label: "Move",
      color: "#38bdf8",
      shortDesc: "Walk fast in formation to ground or cover (exposed while moving).",
      icon: '<path d="M5 12h12m0 0-4-4m4 4-4 4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    },
    recon: {
      id: "recon",
      label: "Recon",
      color: "#34d399",
      shortDesc: "Sneak low and slow to reveal hidden enemies in groves before ambush.",
      icon: '<circle cx="11" cy="11" r="6" stroke="currentColor" stroke-width="2" fill="none"/><path d="m20 20-4.2-4.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
    },
    hold: {
      id: "hold",
      label: "Hold",
      color: "#22c55e",
      shortDesc: "Brace behind cover, fire steady aimed shots, reload safely & rally.",
      icon: '<path d="M12 3 5 6v6c0 4.5 3 7.8 7 9 4-1.2 7-4.5 7-9V6l-7-3z" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>'
    },
    smoke: {
      id: "smoke",
      label: "Smoke",
      color: "#f59e0b",
      shortDesc: "Pop thermal smoke canisters to block enemy line-of-sight across a lane.",
      icon: '<path d="M7 16a4 4 0 0 1-.5-7.9A5 5 0 0 1 16 7a3.5 3.5 0 0 1 1 6.9H7z" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>'
    },
    fallback: {
      id: "fallback",
      label: "Fall Back",
      color: "#60a5fa",
      shortDesc: "Bound backward under covering fire to escape suppression & assault.",
      icon: '<path d="M19 12H7m0 0 4-4m-4 4 4 4" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    },
    ambush: {
      id: "ambush",
      label: "Ambush",
      color: "#10b981",
      shortDesc: "Hide out of sight & hold fire until enemies walk close, then spring!",
      icon: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/>'
    },
    overwatch: {
      id: "overwatch",
      label: "Overwatch",
      color: "#fbbf24",
      shortDesc: "Lock onto a lane from cover; auto-ambush any enemy stepping into view.",
      icon: '<path d="M12 20 4 6h16l-8 14z" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/><circle cx="12" cy="11" r="1.5" fill="currentColor"/>'
    },
    suppress: {
      id: "suppress",
      label: "Suppress",
      color: "#f87171",
      shortDesc: "Pour continuous automatic bursts to pin enemy heads down (-70% fire).",
      icon: '<path d="M3 8h10M3 12h15M3 16h12M19 10l2 2-2 2" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
    },
    assault: {
      id: "assault",
      label: "Assault",
      color: "#ef4444",
      shortDesc: "Sprint close, auto-toss pulse-frags into cover & clear fortified foes.",
      icon: '<path d="M13 2 4 14h7l-1 8 10-12h-7l0-8z" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>'
    }
  };

  // Data-driven Unit Type Profiles (ready for Level: Platoon!)
  // Every unit supports all 9 actions, with specialized multipliers per role.
  const UNIT_TYPES = {
    pulse_rifle: {
      id: "pulse_rifle",
      name: "Pulse Rifle Squad",
      role: "Balanced Frontier Infantry",
      soldiers: 8,
      maxHp: 100,
      moveSpeed: 76,
      fireRange: 255,
      fireRate: 1.0,
      damage: 1.0,
      armor: 1.0,
      actionMods: {
        move: 1.0,
        recon: 1.0,
        hold: 1.1,
        smoke: 1.0,
        fallback: 1.05,
        ambush: 1.0,
        overwatch: 1.05,
        suppress: 1.0,
        assault: 1.0
      }
    },
    stealth_scout: {
      id: "stealth_scout",
      name: "Recon Stalker Team",
      role: "Stealth & Ambush Specialists",
      soldiers: 6,
      maxHp: 78,
      moveSpeed: 88,
      fireRange: 235,
      fireRate: 0.95,
      damage: 0.95,
      armor: 0.85,
      actionMods: {
        move: 1.15,
        recon: 1.55,
        hold: 0.85,
        smoke: 1.1,
        fallback: 1.2,
        ambush: 1.6,
        overwatch: 1.0,
        suppress: 0.7,
        assault: 0.85
      }
    },
    heavy_repeater: {
      id: "heavy_repeater",
      name: "Heavy Repeater Team",
      role: "Suppression & Lane Denial",
      soldiers: 6,
      maxHp: 112,
      moveSpeed: 54,
      fireRange: 300,
      fireRate: 1.45,
      damage: 1.05,
      armor: 1.18,
      actionMods: {
        move: 0.75,
        recon: 0.65,
        hold: 1.25,
        smoke: 0.8,
        fallback: 0.8,
        ambush: 0.75,
        overwatch: 1.4,
        suppress: 1.75,
        assault: 0.6
      }
    },
    breacher: {
      id: "breacher",
      name: "Shock Breacher Squad",
      role: "Close-Quarters Assault & Smoke",
      soldiers: 8,
      maxHp: 115,
      moveSpeed: 84,
      fireRange: 205,
      fireRate: 1.15,
      damage: 1.15,
      armor: 1.15,
      actionMods: {
        move: 1.1,
        recon: 0.8,
        hold: 0.95,
        smoke: 1.35,
        fallback: 1.0,
        ambush: 1.15,
        overwatch: 0.85,
        suppress: 0.9,
        assault: 1.65
      }
    }
  };

  global.CL4Units = {
    ACTION_ORDER,
    ACTION_DEFS,
    UNIT_TYPES
  };
})(window);
