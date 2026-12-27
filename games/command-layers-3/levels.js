(function (global) {
  "use strict";

  const WORLD_W = 1000;
  const WORLD_H = 620;

  const LEVELS = [
    {
      id: 1,
      code: "OP 01",
      name: "Stone Wall Crossing",
      comboTag: "Move + Hold",
      tagline: "Bound between olive cover, then anchor behind the limestone ridge.",
      objectiveText: "Capture Stone Ridge & clear enemy scouts",
      briefGoal: "Cross the sunlit dry wash, anchor behind the northern stone wall, and hold the Gold Stone Ridge objective.",
      briefCombo: "Use Move to bound your squads through the olive groves, then issue Hold directly behind the limestone wall so your rifles dig in with hard cover.",
      briefWhyFail: "Marching straight across open sand with Move alone leaves your squads exposed with zero cover—enemy rifles behind the wall will shred them.",
      doctrineTip: "Move between green olive groves to stay sheltered, then tap Hold behind the limestone wall to gain +60% hard cover and superior fire accuracy.",
      winDebrief: "Clean crossing. Bounding through olive cover and anchoring with Hold behind limestone turned an uphill firefight into a decisive win.",
      loseDebrief: "Your squads got caught in the open dry wash. Bound from grove to grove with Move, then dig in with Hold behind the stone walls.",
      winType: "capture_or_clear",
      contours: [
        { x: 500, y: 155, rx: 310, ry: 115, rot: -0.04, level: 1 },
        { x: 510, y: 135, rx: 210, ry: 72, rot: -0.04, level: 2 },
        { x: 185, y: 470, rx: 160, ry: 85, rot: 0.15, level: 1 },
        { x: 835, y: 480, rx: 150, ry: 80, rot: -0.12, level: 1 }
      ],
      roads: [
        [{ x: 485, y: 620 }, { x: 495, y: 410 }, { x: 510, y: 245 }, { x: 530, y: 0 }]
      ],
      groves: [
        { x: 255, y: 410, r: 62 },
        { x: 350, y: 315, r: 54 },
        { x: 700, y: 370, r: 58 },
        { x: 760, y: 240, r: 52 },
        { x: 180, y: 230, r: 55 }
      ],
      walls: [
        { x1: 370, y1: 250, x2: 475, y2: 246 },
        { x1: 535, y1: 244, x2: 645, y2: 250 },
        { x1: 395, y1: 155, x2: 605, y2: 155 },
        { x1: 245, y1: 515, x2: 335, y2: 505 }
      ],
      buildings: [
        { x: 765, y: 78, w: 96, h: 62, rot: 0.06, name: "Farmhouse" },
        { x: 115, y: 95, w: 84, h: 56, rot: -0.05, name: "Barn" }
      ],
      objectives: [
        { id: "ridge", x: 505, y: 215, r: 56, label: "Stone Ridge", holdTime: 5.5 }
      ],
      playerSpawns: [
        { name: "1st Squad", x: 270, y: 540, soldiers: 9 },
        { name: "2nd Squad", x: 500, y: 555, soldiers: 9 },
        { name: "3rd Squad", x: 720, y: 535, soldiers: 9 }
      ],
      enemies: [
        { id: "e1", name: "Ridge Rifles", role: "rifle", x: 505, y: 128, soldiers: 8, behavior: "hold" },
        { id: "e2", name: "East Scouts", role: "rifle", x: 745, y: 215, soldiers: 6, behavior: "hold" }
      ]
    },

    {
      id: 2,
      code: "OP 02",
      name: "The MG Lane",
      comboTag: "Suppress + Move",
      tagline: "Pin the heavy machine gun so flanking squads can slip through the orchard.",
      objectiveText: "Neutralize MG Nest & seize Courtyard",
      briefGoal: "Neutralize the enemy Heavy MG Nest locking down the central courtyard and capture the Gold Courtyard.",
      briefCombo: "Put 1st Squad on Suppress directly onto the MG Nest to pin its gunner, while 2nd & 3rd Squads Move through the olive orchard flanks to hit its exposed side.",
      briefWhyFail: "Moving squads forward without suppressing the MG gets them pinned in seconds—its rapid fire stops any frontal advance cold.",
      doctrineTip: "Tap Suppress and then tap the MG Nest. Once the red suppression bar fills above 65%, the MG's fire drops by ~70% and your flankers can Move safely.",
      winDebrief: "Textbook fire-and-maneuver. Pinning the MG Nest cut its lethal burst rate so your maneuvering squads rolled up the courtyard.",
      loseDebrief: "The Heavy MG shredded unsuppressed movement. Lock 1 squad onto Suppress against the MG first, then flank through the olive orchards with Move.",
      winType: "capture_or_clear",
      contours: [
        { x: 500, y: 125, rx: 280, ry: 95, rot: 0, level: 1 },
        { x: 500, y: 105, rx: 170, ry: 55, rot: 0, level: 2 }
      ],
      roads: [
        [{ x: 500, y: 620 }, { x: 500, y: 120 }, { x: 500, y: 0 }],
        [{ x: 0, y: 210 }, { x: 500, y: 210 }, { x: 1000, y: 210 }]
      ],
      groves: [
        { x: 205, y: 375, r: 66 },
        { x: 215, y: 245, r: 58 },
        { x: 795, y: 380, r: 64 },
        { x: 785, y: 250, r: 56 }
      ],
      walls: [
        { x1: 420, y1: 440, x2: 580, y2: 440 },
        { x1: 435, y1: 155, x2: 565, y2: 155 },
        { x1: 270, y1: 310, x2: 335, y2: 280 },
        { x1: 665, y1: 280, x2: 730, y2: 310 }
      ],
      buildings: [
        { x: 315, y: 88, w: 90, h: 58, rot: 0, name: "West Shed" },
        { x: 605, y: 88, w: 90, h: 58, rot: 0, name: "East Shed" },
        { x: 95, y: 470, w: 80, h: 54, rot: 0.08, name: "Mill" }
      ],
      objectives: [
        { id: "courtyard", x: 500, y: 185, r: 58, label: "Courtyard", holdTime: 5 }
      ],
      playerSpawns: [
        { name: "1st Squad", x: 500, y: 495, soldiers: 9 },
        { name: "2nd Squad", x: 240, y: 525, soldiers: 9 },
        { name: "3rd Squad", x: 755, y: 525, soldiers: 9 }
      ],
      enemies: [
        { id: "e1", name: "Heavy MG Nest", role: "mg", x: 500, y: 122, soldiers: 6, behavior: "hold" },
        { id: "e2", name: "Orchard Guard", role: "rifle", x: 725, y: 175, soldiers: 6, behavior: "hold" }
      ]
    },

    {
      id: 3,
      code: "OP 03",
      name: "Crossroads Counterattack",
      comboTag: "Hold + Overwatch",
      tagline: "Anchor the stone compound and ambush enemy waves down both roads.",
      objectiveText: "Repel all 3 counterattack squads",
      briefGoal: "Defend the central Mediterranean crossroads against three enemy counterattack squads advancing from the west, north, and east.",
      briefCombo: "Anchor 1 squad on Hold behind the central stone wall while setting 2 squads on Overwatch covering the left and right road approaches.",
      briefWhyFail: "Parking everyone on Hold lets attackers close into grenade range uncontested. Overwatch triggers lethal first-shot ambushes the instant enemies step onto the roads.",
      doctrineTip: "Place Overwatch squads near the crossroads flanks facing the incoming roads. Every moving enemy that enters the watch sector gets hit by an instant high-accuracy ambush.",
      winDebrief: "Textbook defense-in-depth. Your Hold anchor absorbed pressure while Overwatch ambushes broke every counterattack before it reached the square.",
      loseDebrief: "Attackers closed in too fast. Keep one squad on Hold at the central walls and set two squads on Overwatch along the west and east roads.",
      winType: "clear_all",
      contours: [
        { x: 500, y: 315, rx: 215, ry: 120, rot: 0, level: 1 },
        { x: 500, y: 315, rx: 125, ry: 68, rot: 0, level: 2 }
      ],
      roads: [
        [{ x: 0, y: 320 }, { x: 500, y: 320 }, { x: 1000, y: 320 }],
        [{ x: 500, y: 0 }, { x: 500, y: 320 }, { x: 500, y: 620 }]
      ],
      groves: [
        { x: 265, y: 190, r: 54 },
        { x: 735, y: 190, r: 54 },
        { x: 280, y: 455, r: 52 },
        { x: 720, y: 455, r: 52 }
      ],
      walls: [
        { x1: 425, y1: 265, x2: 575, y2: 265 },
        { x1: 410, y1: 285, x2: 410, y2: 365 },
        { x1: 590, y1: 285, x2: 590, y2: 365 },
        { x1: 435, y1: 382, x2: 565, y2: 382 }
      ],
      buildings: [
        { x: 350, y: 455, w: 82, h: 52, rot: -0.04, name: "Storehouse" },
        { x: 575, y: 455, w: 82, h: 52, rot: 0.04, name: "Cistern" }
      ],
      objectives: [
        { id: "crossroads", x: 500, y: 322, r: 54, label: "Crossroads", holdTime: 999 }
      ],
      playerSpawns: [
        { name: "1st Squad", x: 500, y: 300, soldiers: 9 },
        { name: "2nd Squad", x: 438, y: 335, soldiers: 9 },
        { name: "3rd Squad", x: 562, y: 335, soldiers: 9 }
      ],
      enemies: [
        { id: "e1", name: "West Assault", role: "rifle", x: 75, y: 318, soldiers: 7, behavior: "attack", targetX: 470, targetY: 320, delay: 1.0 },
        { id: "e2", name: "East Assault", role: "rifle", x: 925, y: 318, soldiers: 7, behavior: "attack", targetX: 530, targetY: 320, delay: 3.5 },
        { id: "e3", name: "North Probe", role: "rifle", x: 500, y: 65, soldiers: 7, behavior: "attack", targetX: 500, targetY: 295, delay: 7.5 }
      ]
    },

    {
      id: 4,
      code: "OP 04",
      name: "Villa Breach",
      comboTag: "Suppress + Assault",
      tagline: "Pin the fortified terracotta villa, then storm the doorway at close quarters.",
      objectiveText: "Breach & capture the Terracotta Villa",
      briefGoal: "Clear the fortified garrison inside the Terracotta Villa and capture the compound.",
      briefCombo: "Use 1–2 squads on Suppress against the Villa to pin its defenders behind the shutters, then send an Assault squad straight into the Villa to breach.",
      briefWhyFail: "Long-range rifle trading stalls against the Villa's 72% stone cover, while a raw Assault without suppression gets mowed down before reaching the door.",
      doctrineTip: "Assault ignores 85% of building cover at close range—but only survives the dash when defenders are pinned by Suppress first.",
      winDebrief: "Decisive breach. Heavy suppression forced the villa defenders down while your Assault squad cleared the interior in seconds.",
      loseDebrief: "Your breacher took unsuppressed fire from the villa windows. Suppress the Villa until the enemy bar turns red, then launch Assault.",
      winType: "capture_or_clear",
      contours: [
        { x: 500, y: 175, rx: 290, ry: 120, rot: 0.03, level: 1 },
        { x: 500, y: 155, rx: 190, ry: 78, rot: 0.03, level: 2 }
      ],
      roads: [
        [{ x: 500, y: 620 }, { x: 500, y: 240 }]
      ],
      groves: [
        { x: 245, y: 365, r: 58 },
        { x: 755, y: 350, r: 58 },
        { x: 315, y: 215, r: 46 }
      ],
      walls: [
        { x1: 355, y1: 375, x2: 465, y2: 375 },
        { x1: 535, y1: 375, x2: 645, y2: 375 },
        { x1: 685, y1: 230, x2: 775, y2: 245 }
      ],
      buildings: [
        { x: 430, y: 118, w: 140, h: 84, rot: 0, name: "Terracotta Villa", garrisonable: true },
        { x: 140, y: 150, w: 80, h: 52, rot: -0.06, name: "Gatehouse" }
      ],
      objectives: [
        { id: "villa", x: 500, y: 160, r: 62, label: "Terracotta Villa", holdTime: 4.5 }
      ],
      playerSpawns: [
        { name: "1st Squad", x: 390, y: 470, soldiers: 9 },
        { name: "2nd Squad", x: 505, y: 485, soldiers: 9 },
        { name: "3rd Squad", x: 620, y: 470, soldiers: 9 }
      ],
      enemies: [
        { id: "e1", name: "Villa Garrison", role: "garrison", x: 500, y: 160, soldiers: 9, behavior: "hold", inBuilding: true },
        { id: "e2", name: "Garden Guard", role: "rifle", x: 725, y: 205, soldiers: 5, behavior: "hold" }
      ]
    },

    {
      id: 5,
      code: "OP 05",
      name: "Exposed Flank",
      comboTag: "Overwatch + Move + Assault",
      tagline: "Guard the olive trail against enemy reserves while your main effort breaches the chapel.",
      objectiveText: "Capture Hilltop Chapel & stop flankers",
      briefGoal: "Seize the Hilltop Chapel on the northwest ridge while defeating enemy reserve squads probing your exposed east flank.",
      briefCombo: "Set 1 squad on Overwatch watching the east olive trail to ambush enemy reserves, while 2 squads Move up behind the stone wall and Assault (or Suppress + Assault) the Chapel.",
      briefWhyFail: "Pushing all 3 squads toward the Chapel lets the east-trail reserves slam into your unguarded rear mid-breach.",
      doctrineTip: "Place 3rd Squad on Overwatch near the east stone wall facing the olive trail. It locks down the flank so 1st & 2nd Squads can safely take the Chapel.",
      winDebrief: "Clean flank security. Overwatch broke the reserve ambush in the olives while your assault element stormed the Hilltop Chapel.",
      loseDebrief: "Enemy flankers hit you from the east olive trail. Leave one squad on Overwatch covering the east approach while the other two take the Chapel.",
      winType: "capture_or_clear",
      contours: [
        { x: 270, y: 165, rx: 245, ry: 115, rot: -0.08, level: 1 },
        { x: 260, y: 150, rx: 155, ry: 72, rot: -0.08, level: 2 },
        { x: 810, y: 250, rx: 150, ry: 100, rot: 0.12, level: 1 }
      ],
      roads: [
        [{ x: 280, y: 620 }, { x: 275, y: 230 }],
        [{ x: 860, y: 0 }, { x: 785, y: 295 }, { x: 645, y: 455 }, { x: 280, y: 495 }]
      ],
      groves: [
        { x: 760, y: 225, r: 60 },
        { x: 725, y: 365, r: 58 },
        { x: 425, y: 300, r: 54 },
        { x: 145, y: 360, r: 54 }
      ],
      walls: [
        { x1: 205, y1: 315, x2: 345, y2: 310 },
        { x1: 550, y1: 390, x2: 655, y2: 365 },
        { x1: 390, y1: 195, x2: 450, y2: 245 }
      ],
      buildings: [
        { x: 205, y: 110, w: 132, h: 78, rot: -0.04, name: "Hilltop Chapel", garrisonable: true },
        { x: 560, y: 115, w: 84, h: 52, rot: 0.05, name: "Rectory" }
      ],
      objectives: [
        { id: "chapel", x: 270, y: 150, r: 58, label: "Hilltop Chapel", holdTime: 4.5 }
      ],
      playerSpawns: [
        { name: "1st Squad", x: 240, y: 500, soldiers: 9 },
        { name: "2nd Squad", x: 385, y: 515, soldiers: 9 },
        { name: "3rd Squad", x: 565, y: 485, soldiers: 9 }
      ],
      enemies: [
        { id: "e1", name: "Chapel Garrison", role: "garrison", x: 270, y: 150, soldiers: 7, behavior: "hold", inBuilding: true },
        { id: "e2", name: "Flank Reserve A", role: "rifle", x: 870, y: 115, soldiers: 6, behavior: "attack", targetX: 430, targetY: 455, delay: 2.5 },
        { id: "e3", name: "Flank Reserve B", role: "rifle", x: 910, y: 275, soldiers: 6, behavior: "attack", targetX: 340, targetY: 430, delay: 10.0 }
      ]
    },

    {
      id: 6,
      code: "OP 06",
      name: "Ridge & Plaza",
      comboTag: "All 5 Actions",
      tagline: "Full platoon doctrine: anchor, pin the ridge MG, watch the east road, flank, and breach.",
      objectiveText: "Capture Town Plaza & clear sector",
      briefGoal: "Seize the fortified Mediterranean Town Plaza while neutralizing the northwest Ridge MG and blocking east-road reinforcements.",
      briefCombo: "Combine all 5 actions: Hold behind the center wall, Suppress the Ridge MG, Overwatch the East Reinforcement Road, Move through the west grove, and Assault the Plaza once pinned.",
      briefWhyFail: "Ignoring any one threat collapses the assault: the Ridge MG pins open ground, east reinforcements hit your flank, and the Plaza garrison shrugs off unsuppressed attacks.",
      doctrineTip: "Start by putting 1st Squad on Suppress (Ridge MG), 3rd Squad on Overwatch (East Road), and 2nd Squad on Move/Hold up the west grove—then shift Suppress to the Plaza and Assault!",
      winDebrief: "Mastery of Platoon Command. Every one of the 5 actions solved a distinct tactical problem to take the Town Plaza cleanly.",
      loseDebrief: "The combined defenses overwhelmed a partial plan. Pin the Ridge MG with Suppress, lock the East Road with Overwatch, and breach the Plaza only after suppressing it.",
      winType: "capture_or_clear",
      contours: [
        { x: 215, y: 135, rx: 195, ry: 95, rot: -0.1, level: 1 },
        { x: 205, y: 120, rx: 118, ry: 55, rot: -0.1, level: 2 },
        { x: 540, y: 185, rx: 200, ry: 105, rot: 0.04, level: 1 }
      ],
      roads: [
        [{ x: 530, y: 620 }, { x: 530, y: 240 }],
        [{ x: 1000, y: 315 }, { x: 650, y: 315 }, { x: 530, y: 240 }],
        [{ x: 0, y: 260 }, { x: 430, y: 230 }]
      ],
      groves: [
        { x: 215, y: 385, r: 60 },
        { x: 325, y: 295, r: 52 },
        { x: 765, y: 410, r: 56 },
        { x: 790, y: 195, r: 52 }
      ],
      walls: [
        { x1: 425, y1: 410, x2: 595, y2: 410 },
        { x1: 155, y1: 165, x2: 270, y2: 150 },
        { x1: 655, y1: 350, x2: 735, y2: 375 },
        { x1: 350, y1: 215, x2: 420, y2: 215 }
      ],
      buildings: [
        { x: 465, y: 138, w: 138, h: 82, rot: 0, name: "Town Hall", garrisonable: true },
        { x: 660, y: 105, w: 86, h: 56, rot: 0.06, name: "Tavern" },
        { x: 95, y: 485, w: 80, h: 52, rot: -0.05, name: "Warehouse" }
      ],
      objectives: [
        { id: "plaza", x: 535, y: 180, r: 64, label: "Town Plaza", holdTime: 5.0 }
      ],
      playerSpawns: [
        { name: "1st Squad", x: 310, y: 520, soldiers: 9 },
        { name: "2nd Squad", x: 505, y: 505, soldiers: 9 },
        { name: "3rd Squad", x: 685, y: 500, soldiers: 9 }
      ],
      enemies: [
        { id: "e1", name: "Ridge MG", role: "mg", x: 215, y: 122, soldiers: 6, behavior: "hold" },
        { id: "e2", name: "Plaza Garrison", role: "garrison", x: 534, y: 178, soldiers: 8, behavior: "hold", inBuilding: true },
        { id: "e3", name: "East Reinforce 1", role: "rifle", x: 940, y: 315, soldiers: 6, behavior: "attack", targetX: 565, targetY: 365, delay: 4.5 },
        { id: "e4", name: "East Reinforce 2", role: "rifle", x: 955, y: 290, soldiers: 6, behavior: "attack", targetX: 520, targetY: 390, delay: 13.5 }
      ]
    }
  ];

  global.CL3_LEVELS = { WORLD_W, WORLD_H, LEVELS };
})(window);
