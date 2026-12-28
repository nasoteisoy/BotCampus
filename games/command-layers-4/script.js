(function (global) {
  "use strict";

  // Level: Squad — 10-beat continuous 3-Act story teaching all 9 squad commands
  // Act 1: Moving Around (Move Open -> Move Cover -> Recon)
  // Act 2: Making Contact & Outnumbered Retreat (Hold -> Smoke -> Fall Back -> Ambush)
  // Act 3: Friendlies Arrive & Counterattack (Overwatch -> Suppress -> Assault)

  // Reinforcements enter from off the map edge and walk in under real orders.
  const EAST_ENTRY_X = global.CL4Sim.WORLD_W + 24;
  const WEST_ENTRY_X = -24;

  class LevelSquadDirector {
    constructor(sim, onUiChange) {
      this.sim = sim;
      this.onUiChange = onUiChange;
      this.reset();
    }

    reset() {
      this.stepIndex = 0;
      this.phase = "prompt"; // prompt | observing | complete
      this.observeTimer = 0;
      this.spottedElapsed = 0;
      this.unlockedActions = ["move"];
      this.beacon = null; // { x, y, r, label, kind: 'point' | 'enemy' | 'cone' }
      this.captainTag = "ORDER · MOVE";
      this.captainIsBehavior = false;
      this.captainText = "";
      this.missionComplete = false;
      this.mgMarchingToRidge = false;
      this.breachLaneSent = false;
      this.stageTimer = 0;
      this.allyKeys = {};

      this.sim.reset();
      // Spawn player's 1st Squad (Frontier Pulse Rifle Squad) on west landing pad
      this.sim.spawnSquad({
        id: "alpha1",
        callsign: "ALPHA-1",
        faction: "player",
        unitType: "pulse_rifle",
        x: 132,
        y: 302,
        facing: 0,
        action: "hold",
        scriptedProtected: true
      });
      this.sim.selectedSquadId = "alpha1";
      this.sim.activeAction = "move";

      // Pre-positioned defenders: on the map from mission start, never popped in later.
      // Hidden OpFor scouts wait in the north crystal grove.
      this.sim.spawnSquad({
        id: "opfor_scout",
        callsign: "OPFOR-SCOUT",
        faction: "enemy",
        unitType: "stealth_scout",
        // Far enough north/east that the blast wall (432,300) is ~255u away,
        // outside ALPHA-1's 220u visor scan, so Recon must creep forward to spot them.
        x: 535,
        y: 75,
        facing: Math.PI * 0.75,
        action: "hold",
        hidden: true,
        hp: 65,
        maxHp: 65
      });
      // OpFor garrison holds the east Comm-Bunker.
      this.sim.spawnSquad({
        id: "opfor_bunker",
        callsign: "OPFOR-BUNKER",
        faction: "enemy",
        unitType: "pulse_rifle",
        x: 836,
        y: 305,
        facing: Math.PI,
        action: "hold",
        hp: 78,
        maxHp: 78
      });

      this.steps = this.buildSteps();
      this.enterStep(0);
    }

    buildSteps() {
      return [
        // STEP 0 — ACT 1: MOVE (Open Ground)
        {
          id: "move_open",
          act: "ACT 1",
          reqAction: "move",
          unlock: ["move"],
          tagOrder: "ORDER · MOVE (OPEN)",
          tagBehavior: "TROOPERS · WALKING IN FORMATION",
          prompt: "Second Lieutenant, tap <strong>ALPHA-1</strong> on the field, pick <strong>Move</strong>, and advance to the forward staging zone.",
          behavior: "Watch your troopers walk in open formation, rifles low — they cover ground fast, but they're completely exposed if anyone opens fire.",
          setup: () => {
            this.beacon = { x: 325, y: 300, r: 44, label: "MOVE HERE", kind: "point" };
          },
          matchOrder: (ord) => ord.action === "move" && global.CL4Sim.dist(ord.x, ord.y, 325, 300) < 150,
          checkDone: (dt) => {
            const a = this.sim.getSquad("alpha1");
            const arrived = a && global.CL4Sim.dist(a.x, a.y, 325, 300) < 34;
            // Wait until the slower patrol actually reaches the staging zone.
            return (arrived && this.observeTimer >= 1.6) || this.observeTimer >= 16;
          }
        },

        // STEP 1 — ACT 1: MOVE (Into Cover)
        {
          id: "move_cover",
          act: "ACT 1",
          reqAction: "move",
          unlock: ["move"],
          tagOrder: "ORDER · MOVE TO COVER",
          tagBehavior: "TROOPERS · CROUCHING IN COVER",
          prompt: "Good. Never linger in the open — order <strong>Move</strong> behind that composite blast wall ahead.",
          behavior: "See each soldier drop behind the alloy blast wall? Crouching in hard cover cuts incoming pulse hits by more than half.",
          setup: () => {
            this.beacon = { x: 432, y: 300, r: 42, label: "COVER WALL", kind: "point" };
          },
          matchOrder: (ord) => ord.action === "move" && global.CL4Sim.dist(ord.x, ord.y, 432, 300) < 140,
          checkDone: () => {
            const a = this.sim.getSquad("alpha1");
            const arrived = a && a.inCover && global.CL4Sim.dist(a.x, a.y, 432, 300) < 36;
            return (arrived && this.observeTimer >= 1.5) || this.observeTimer >= 16;
          }
        },

        // STEP 2 — ACT 1: RECON (Spot Hidden Scouts)
        {
          id: "recon",
          act: "ACT 1",
          reqAction: "recon",
          unlock: ["move", "recon"],
          tagOrder: "ORDER · RECON",
          tagBehavior: "TROOPERS · SNEAKING & SCANNING",
          prompt: "Motion ping in the north crystal grove! Order <strong>Recon</strong> up to the north end of the blast wall to scan ahead without being seen.",
          behavior: "Your troopers sneak low and stay hidden while scanning ahead — they spot the enemy ambush first without drawing fire, so you can dig in on your own terms.",
          setup: () => {
            // The hidden OpFor scouts have been in the north grove since mission start.
            // Stealth vantage: north end of the forward blast wall, ~181u from the scouts.
            // Inside ALPHA-1's visor scan (220u) once it creeps up, far outside the scouts' detection (85u).
            this.beacon = { x: 430, y: 222, r: 42, label: "RECON SPOT", kind: "point" };
          },
          matchOrder: (ord) => ord.action === "recon",
          checkDone: (dt) => {
            const sc = this.sim.getSquad("opfor_scout");
            const a = this.sim.getSquad("alpha1");
            const creptIn = a && global.CL4Sim.dist(a.x, a.y, 430, 222) < 40;
            // Safety net only: the sim's visor scan normally reveals the scouts first.
            if (sc && !sc.revealed && creptIn && a.action === "recon") {
              this.sim.markSpotted(sc);
            }
            // Once the scouts are SPOTTED!, the Recon job is done: hold the reveal beat
            // for ~1.5 game-seconds, then advance without waiting for ALPHA-1 to reach
            // the beacon. ALPHA-1 stays under full manual control (no auto-stop).
            if (sc && sc.revealed) {
              this.spottedElapsed = (this.spottedElapsed || 0) + (dt || 0) * this.sim.speed;
            }
            return (sc && sc.revealed && this.spottedElapsed >= 1.5) || this.observeTimer >= 24;
          }
        },

        // STEP 3 — ACT 2: HOLD (Making Contact)
        {
          id: "hold",
          act: "ACT 2",
          reqAction: "hold",
          unlock: ["move", "recon", "hold"],
          tagOrder: "ORDER · HOLD",
          tagBehavior: "TROOPERS · BRACED FIRE & RALLY",
          prompt: "Contact! OpFor troopers pushing the center lane — order <strong>Hold</strong> at the blast wall to dig in and trade steady fire.",
          waitTag: "SITUATION",
          waitText: "Hold steady — movement east...",
          readyToPrompt: () => {
            const e = this.sim.getSquad("opfor_1");
            return !!(e && e.alive && this.sim.isEnemyVisibleToPlayer(e));
          },
          behavior: "On Hold, individual soldiers brace pulse rifles on cover, fire steady aimed shots, reload safely, and rally away suppression.",
          setup: () => {
            const sc = this.sim.getSquad("opfor_scout");
            if (sc) {
              sc.hidden = false;
              sc.revealed = true;
            }
            if (!this.sim.getSquad("opfor_1")) {
              this.sim.spawnSquad({
                id: "opfor_1",
                callsign: "OPFOR-1",
                faction: "enemy",
                unitType: "pulse_rifle",
                // March in from off the east edge and advance into contact
                // so ALPHA-1 has time to reach the blast wall before taking fire.
                x: EAST_ENTRY_X,
                y: 270,
                facing: Math.PI,
                action: "hold",
                hp: 90,
                maxHp: 90
              });
              // Stop inside ALPHA-1's vision from the blast wall so Contact is visible.
              this.sim.issueOrder("opfor_1", "move", { x: 610, y: 275 });
            }
            // South stretch of the same blast wall, clear of ALPHA-1 (which ends Recon near
            // the north end), so tapping the beacon is not read as tapping the squad.
            this.beacon = { x: 432, y: 346, r: 44, label: "HOLD WALL", kind: "point" };
          },
          matchOrder: (ord) => ord.action === "hold",
          checkDone: () => this.observeTimer >= 4.0
        },

        // STEP 4 — ACT 2: SMOKE (Outnumbered — Blind the Crossfire)
        {
          id: "smoke",
          act: "ACT 2",
          reqAction: "smoke",
          unlock: ["move", "recon", "hold", "smoke"],
          tagOrder: "ORDER · SMOKE",
          tagBehavior: "TROOPERS · POPPING THERMAL SMOKE",
          prompt: "Heavy repeater on the ridge — you're outnumbered and your lane is exposed! Order <strong>Smoke</strong> between you and the enemy to blind them.",
          waitTag: "SITUATION",
          waitText: "Hold steady — heavy weapons moving onto the ridge...",
          readyToPrompt: () => {
            const mg = this.sim.getSquad("opfor_mg");
            if (!mg || !mg.alive) return true;
            const a = this.sim.getSquad("alpha1");
            const firing = mg.action === "suppress" || mg.soldiers.some((s) => s.alive && s.muzzleFlash > 0);
            const close = a && global.CL4Sim.dist(a.x, a.y, mg.x, mg.y) < 340;
            return this.sim.isEnemyVisibleToPlayer(mg) && (firing || close);
          },
          behavior: "Individual soldiers toss thermal smoke canisters forward — that billowing cloud breaks enemy line-of-sight so they can't lock onto you.",
          setup: () => {
            if (!this.sim.getSquad("opfor_mg")) {
              this.sim.spawnSquad({
                id: "opfor_mg",
                callsign: "OPFOR-MG",
                faction: "enemy",
                unitType: "heavy_repeater",
                // March in from off the east edge to the ridge; suppress once there.
                x: EAST_ENTRY_X,
                y: 356,
                facing: Math.PI,
                action: "move",
                hp: 105,
                maxHp: 105
              });
              this.sim.issueOrder("opfor_mg", "move", { x: 640, y: 345 });
              this.mgMarchingToRidge = true;
            }
            this.beacon = { x: 545, y: 320, r: 48, label: "DROP SMOKE", kind: "point" };
          },
          matchOrder: (ord) => ord.action === "smoke",
          checkDone: () => this.sim.smokes.length > 0 && this.observeTimer >= 2.8
        },

        // STEP 5 — ACT 2: FALL BACK (Give Up Position Under Suppression + Assault)
        {
          id: "fallback",
          act: "ACT 2",
          reqAction: "fallback",
          unlock: ["move", "recon", "hold", "smoke", "fallback"],
          tagOrder: "ORDER · FALL BACK",
          tagBehavior: "TROOPERS · BOUNDING BACKWARD",
          prompt: "OpFor breachers are rushing your pinned wall! You lack the numbers to stay — order <strong>Fall Back</strong> to the rear ridge wall now.",
          waitTag: "SITUATION",
          waitText: "Hold steady — breachers closing on the wall...",
          readyToPrompt: () => {
            const br = this.sim.getSquad("opfor_breach");
            const a = this.sim.getSquad("alpha1");
            if (!br || !br.alive || !a) return true;
            return this.sim.isEnemyVisibleToPlayer(br) && global.CL4Sim.dist(a.x, a.y, br.x, br.y) < 260;
          },
          behavior: "Watch your troopers keep heads low, fire quick covering bursts, and bound backward — breaking free of suppression before the breach hits.",
          setup: () => {
            if (!this.sim.getSquad("opfor_breach")) {
              this.sim.spawnSquad({
                id: "opfor_breach",
                callsign: "OPFOR-BREACH",
                faction: "enemy",
                unitType: "breacher",
                // March in from off the east edge toward the blast wall.
                x: EAST_ENTRY_X,
                y: 382,
                facing: Math.PI,
                action: "assault",
                hp: 95,
                maxHp: 95
              });
              this.sim.issueOrder("opfor_breach", "move", { x: 492, y: 318 });
            }
            const a = this.sim.getSquad("alpha1");
            if (a) a.suppression = Math.max(a.suppression, 64);
            this.beacon = { x: 196, y: 310, r: 44, label: "FALL BACK", kind: "point" };
          },
          matchOrder: (ord) => ord.action === "fallback",
          checkDone: () => {
            const a = this.sim.getSquad("alpha1");
            const arrived = a && global.CL4Sim.dist(a.x, a.y, 196, 310) < 42;
            return (arrived && this.observeTimer >= 1.8) || this.observeTimer >= 20;
          }
        },

        // STEP 6 — ACT 2->3: AMBUSH (Hide Out of Sight & Spring Trap!)
        {
          id: "ambush",
          act: "ACT 2",
          reqAction: "ambush",
          unlock: ["move", "recon", "hold", "smoke", "fallback", "ambush"],
          tagOrder: "ORDER · AMBUSH",
          tagBehavior: "TROOPERS · STEALTH SHIMMER & TRAP",
          prompt: "Their breachers took our wall and think we routed. Order <strong>Ambush</strong> in the south moss grove — hide out of sight until they walk past!",
          waitTag: "SITUATION",
          waitText: "Hold steady — breachers moving up on the center wall...",
          readyToPrompt: () => {
            const a = this.sim.getSquad("alpha1");
            const br = this.sim.getSquad("opfor_breach");
            const atRear = a && global.CL4Sim.dist(a.x, a.y, 196, 310) < 70;
            if (!br || !br.alive) return !!atRear;
            const nearCenter = global.CL4Sim.dist(br.x, br.y, 458, 300) < 150;
            return !!atRear && nearCenter;
          },
          behavior: "Troopers engage stealth shimmer and hold fire completely — invisible until the enemy steps into point-blank range, then everyone opens up at once!",
          setup: () => {
            // OpFor takes over your former blast wall; breachers sweep south toward your ambush grove
            const mg = this.sim.getSquad("opfor_mg");
            if (mg && mg.alive) {
              this.mgMarchingToRidge = false;
              this.sim.issueOrder("opfor_mg", "move", { x: 484, y: 296 });
            }
            const br = this.sim.getSquad("opfor_breach");
            if (br && br.alive) {
              // Breachers pushed ALPHA-1 off the blast wall in the Fall Back beat: hold them
              // wherever they actually are until ALPHA-1 is hidden in the south grove.
              this.sim.issueOrder("opfor_breach", "hold", { x: br.x, y: br.y });
            }
            this.breachLaneSent = false;
            this.beacon = { x: 330, y: 472, r: 44, label: "HIDE & AMBUSH", kind: "point" };
          },
          matchOrder: (ord) => ord.action === "ambush",
          checkDone: () => {
            const a = this.sim.getSquad("alpha1");
            const br = this.sim.getSquad("opfor_breach");
            // Once ALPHA-1 has arrived and is hidden in ambush, send the breachers past the
            // south grove along a lane ~100u north of it: inside the 152u ambush radius,
            // never on top of ALPHA-1.
            const ready = a && a.action === "ambush" && a.hidden &&
              global.CL4Sim.dist(a.x, a.y, 330, 472) < 36;
            if (ready && br && br.alive && !this.breachLaneSent) {
              this.breachLaneSent = true;
              // Patrol south-west past the grove, passing ~100-110u from ALPHA-1.
              this.sim.issueOrder("opfor_breach", "move", { x: 170, y: 405 });
            }
            // Hold the beat after the trap springs so the volley and follow-up fire visibly
            // wreck the breachers as they pass the grove, with a long safety.
            const sinceSpring = a && a.ambushSprungAt > 0 ? this.sim.time - a.ambushSprungAt : -1;
            const breachDone = !br || !br.alive;
            // 55 game-seconds: ALPHA-1 sneaks in at Recon pace, then waits for the breachers.
            return (sinceSpring >= 2.5 && (breachDone || sinceSpring >= 4.5)) || this.observeTimer >= 55;
          }
        },

        // STEP 7 — ACT 3: OVERWATCH (Friendlies Arrive — Lock Down the Flank)
        {
          id: "overwatch",
          act: "ACT 3",
          reqAction: "overwatch",
          unlock: ["move", "recon", "hold", "smoke", "fallback", "ambush", "overwatch"],
          tagOrder: "ORDER · OVERWATCH",
          tagBehavior: "TROOPERS · LOCKING THE LANE",
          prompt: "Allied squads Bravo-2 and Charlie-3 just landed! Order <strong>Overwatch</strong> down the south approach road to ambush incoming flankers.",
          waitTag: "SITUATION",
          waitText: "Hold steady — flankers moving down the south road...",
          readyToPrompt: () => {
            const fl = this.sim.getSquad("opfor_flank");
            if (!fl || !fl.alive) return true;
            return this.sim.isEnemyVisibleToPlayer(fl);
          },
          behavior: "Unlike Hold, Overwatch aims every rifle down one specific lane — troops wait in cover, then hammer any hostile that steps into the scanner cone.",
          setup: () => {
            // Spawn friendly platoon reinforcements!
            if (!this.sim.getSquad("bravo2")) {
              this.sim.spawnSquad({
                id: "bravo2",
                callsign: "BRAVO-2",
                faction: "ally",
                unitType: "pulse_rifle",
                // March in from off the west edge.
                x: WEST_ENTRY_X,
                y: 168,
                facing: 0,
                action: "move",
                scriptedProtected: true
              });
              this.sim.issueOrder("bravo2", "move", { x: 355, y: 175 });
            }
            if (!this.sim.getSquad("charlie3")) {
              this.sim.spawnSquad({
                id: "charlie3",
                callsign: "CHARLIE-3",
                faction: "ally",
                unitType: "breacher",
                // March in from off the west edge.
                x: WEST_ENTRY_X,
                y: 355,
                facing: 0,
                action: "move",
                scriptedProtected: true
              });
              this.sim.issueOrder("charlie3", "move", { x: 268, y: 315 });
            }
            this.sim.addCallout(150, 250, "ALLIED PLATOON ARRIVING!", "#86b36b");

            // OpFor flanker marches down south road
            if (!this.sim.getSquad("opfor_flank")) {
              this.sim.spawnSquad({
                id: "opfor_flank",
                callsign: "OPFOR-FLANK",
                faction: "enemy",
                unitType: "pulse_rifle",
                // March in from off the east edge down the south road.
                x: EAST_ENTRY_X,
                y: 472,
                facing: Math.PI,
                action: "move",
                hp: 65,
                maxHp: 65
              });
              this.sim.issueOrder("opfor_flank", "move", { x: 435, y: 470 });
            }
            this.beacon = { x: 525, y: 470, r: 46, label: "OVERWATCH LANE", kind: "cone" };
          },
          matchOrder: (ord) => ord.action === "overwatch",
          checkDone: () => {
            const fl = this.sim.getSquad("opfor_flank");
            return (fl && (!fl.alive || fl.hp < 42) && this.observeTimer >= 2.8) || this.observeTimer >= 22;
          }
        },

        // STEP 8 — ACT 3: SUPPRESS (Pin Your Old Wall for Allied Flank)
        {
          id: "suppress",
          act: "ACT 3",
          reqAction: "suppress",
          unlock: ["move", "recon", "hold", "smoke", "fallback", "ambush", "overwatch", "suppress"],
          tagOrder: "ORDER · SUPPRESS",
          tagBehavior: "TROOPERS · CONTINUOUS PINNING FIRE",
          prompt: "Time to take our blast wall back! Order <strong>Suppress</strong> on the OpFor heavy repeater holding our old wall so Bravo-2 can flank up.",
          behavior: "Your troopers pour rapid, continuous automatic bursts — forcing enemy heads down and cutting return fire by 70% while Bravo closes in.",
          setup: () => {
            // The heavy repeater stays wherever it marched; no respawn, no repositioning.
            const mg = this.sim.getSquad("opfor_mg");
            const tx = mg ? mg.x : 486;
            const ty = mg ? mg.y : 300;
            this.beacon = { x: tx, y: ty, r: 46, label: "SUPPRESS MG", kind: "enemy", enemyId: mg ? mg.id : null };
          },
          matchOrder: (ord) => ord.action === "suppress",
          checkDone: () => {
            const mg = this.sim.getSquad("opfor_mg");
            // Bravo-2 flanks up once player starts suppressing!
            const b2 = this.sim.getSquad("bravo2");
            if (b2 && mg && mg.alive && this.observeTimer > 0.6) {
              this.sim.issueOrder("bravo2", "assault", { x: mg.x, y: mg.y, enemyId: mg.id });
            }
            return (mg && (!mg.alive || mg.suppression >= 55) && this.observeTimer >= 3.6) || this.observeTimer >= 16;
          }
        },

        // STEP 9 — ACT 3: ASSAULT (Retake & Storm the Comm-Bunker!)
        {
          id: "assault",
          act: "ACT 3",
          reqAction: "assault",
          unlock: ["move", "recon", "hold", "smoke", "fallback", "ambush", "overwatch", "suppress", "assault"],
          tagOrder: "ORDER · ASSAULT",
          tagBehavior: "TROOPERS · SPRINTING & TOSSING FRAGS",
          prompt: "Bravo and Charlie have the bunker pinned — order <strong>Assault</strong> on the bunker to breach and take Sector 4.",
          waitTag: "SITUATION",
          waitText: "Bravo and Charlie are pushing up to pin the bunker — hold ready!",
          readyToPrompt: () => this.alliesPinningBunker() && this.midMapClear(),
          behavior: "Troopers sprint in close, automatically toss glowing pulse-frag grenades into fortified cover, and clear the bunker at point-blank range!",
          setup: () => {
            // The Comm-Bunker garrison has held the east bunker since mission start.
            // Lingering enemies stay on the field until defeated; nobody is removed or moved.
            const bunkerSq = this.sim.getSquad("opfor_bunker");
            // Allies keep their Act 3 push; they only suppress the bunker once in range.
            this.beacon = bunkerSq
              ? { x: bunkerSq.x, y: bunkerSq.y, r: 54, label: "ASSAULT BUNKER", kind: "enemy", enemyId: bunkerSq.id }
              : null;
          },
          matchOrder: (ord) => ord.action === "assault",
          checkDone: () => {
            const bk = this.sim.getSquad("opfor_bunker");
            const a = this.sim.getSquad("alpha1");
            const closed = a && bk && global.CL4Sim.dist(a.x, a.y, bk.x, bk.y) < 120;
            // Let the slower assault sprint reach the bunker before a safety advance.
            return (bk && !bk.alive && this.observeTimer >= 1.8) || (closed && this.observeTimer >= 16) || this.observeTimer >= 26;
          }
        }
      ];
    }

    getCurrentStep() {
      return this.steps[this.stepIndex] || null;
    }

    enterStep(idx) {
      if (idx >= this.steps.length) {
        this.missionComplete = true;
        this.phase = "complete";
        this.beacon = null;
        this.captainTag = "MISSION COMPLETE";
        this.captainIsBehavior = true;
        this.captainText = "Outstanding work, Second Lieutenant! Sector 4 is ours — your squad mastered all 9 commands. Ready for <strong>Level: Platoon</strong>.";
        if (global.CL4Audio) global.CL4Audio.playAmbush();
        this.notify(true);
        return;
      }

      this.stepIndex = idx;
      this.phase = "prompt";
      this.observeTimer = 0;
      this.spottedElapsed = 0;

      const st = this.steps[idx];
      this.unlockedActions = st.unlock.slice();
      this.sim.activeAction = st.reqAction;
      this.sim.selectedSquadId = "alpha1";

      st.setup();
      this.stageTimer = 0;
      if (idx >= 7) this.sim.act3Medic = true;

      if (st.readyToPrompt && !st.readyToPrompt()) {
        this.phase = "staging";
        this.beacon = null;
        this.captainTag = st.waitTag || "SITUATION";
        this.captainIsBehavior = false;
        this.captainText = st.waitText || "Hold steady...";
      } else {
        this.phase = "prompt";
        this.captainTag = st.tagOrder;
        this.captainIsBehavior = false;
        this.captainText = st.prompt;
      }

      if (global.CL4Audio && idx > 0) global.CL4Audio.playComms();
      this.notify(true);
    }

    midMapEnemies() {
      return ["opfor_scout", "opfor_1", "opfor_mg", "opfor_flank", "opfor_breach"]
        .map((id) => this.sim.getSquad(id))
        .filter((e) => e && e.alive);
    }

    midMapClear() {
      return this.midMapEnemies().every((e) => e.suppression >= 55 || e.hp <= 1);
    }

    alliesPinningBunker() {
      const bk = this.sim.getSquad("opfor_bunker");
      if (!bk || !bk.alive) return true;
      const allies = ["bravo2", "charlie3"].map((id) => this.sim.getSquad(id)).filter((s) => s && s.alive);
      if (!allies.length) return false;
      return allies.every((s) => {
        const d = global.CL4Sim.dist(s.x, s.y, bk.x, bk.y);
        const reach = Math.min(this.sim.weaponRange(s), 230);
        return d <= reach && s.action === "suppress" && s.targetSquadId === bk.id && this.sim.isEnemyVisibleToPlayer(bk);
      });
    }

    orderAlly(id, action, target) {
      const sq = this.sim.getSquad(id);
      if (!sq || !sq.alive) return;
      const key = action + ":" + (target.enemyId || "") + ":" + Math.round(target.x / 12) + ":" + Math.round(target.y / 12);
      if (this.allyKeys[id] === key) return;
      this.allyKeys[id] = key;
      this.sim.issueOrder(id, action, target);
    }

    nearestMidEnemy(from) {
      let best = null;
      let bestD = 1e9;
      for (const e of this.midMapEnemies()) {
        const d = global.CL4Sim.dist(from.x, from.y, e.x, e.y);
        if (d < bestD) { bestD = d; best = e; }
      }
      return best;
    }

    // Act 3: Bravo and Charlie advance, clear mid-map enemies, then pin the bunker.
    updateAlliedPush() {
      if (this.stepIndex < 8 || this.missionComplete) return;
      const bk = this.sim.getSquad("opfor_bunker");
      // Close enough that each ally is inside its own weapon range AND vision (235),
      // so the bunker is actually visible and the suppression beams are real.
      const pins = {
        bravo2: { x: 655, y: 235 },
        charlie3: { x: 660, y: 375 }
      };
      for (const id of ["bravo2", "charlie3"]) {
        const sq = this.sim.getSquad(id);
        if (!sq || !sq.alive) continue;
        const mid = this.nearestMidEnemy(sq);
        if (mid && !this.midMapClear()) {
          const d = global.CL4Sim.dist(sq.x, sq.y, mid.x, mid.y);
          const reach = this.sim.weaponRange(sq) - 20;
          if (d > reach) {
            const ang = Math.atan2(mid.y - sq.y, mid.x - sq.x);
            this.orderAlly(id, "move", {
              x: mid.x - Math.cos(ang) * (reach * 0.72),
              y: mid.y - Math.sin(ang) * (reach * 0.72)
            });
          } else {
            this.orderAlly(id, "assault", { x: mid.x, y: mid.y, enemyId: mid.id });
          }
          continue;
        }
        if (!bk || !bk.alive) continue;
        const pin = pins[id];
        const dPin = global.CL4Sim.dist(sq.x, sq.y, pin.x, pin.y);
        const dBk = global.CL4Sim.dist(sq.x, sq.y, bk.x, bk.y);
        const pinRange = Math.min(this.sim.weaponRange(sq) - 12, 220);
        if (dBk > pinRange && dPin > 22) {
          this.orderAlly(id, "move", pin);
        } else {
          this.orderAlly(id, "suppress", { x: bk.x, y: bk.y, enemyId: bk.id });
        }
      }
    }

    onPlayerOrder(order) {
      if (this.missionComplete || (this.phase !== "prompt" && this.phase !== "staging")) return;
      const st = this.getCurrentStep();
      if (!st) return;

      if (st.matchOrder(order)) {
        this.phase = "observing";
        this.observeTimer = 0;
        this.captainTag = st.tagBehavior;
        this.captainIsBehavior = true;
        this.captainText = st.behavior;
        this.notify(true);
      }
    }

    skipStep() {
      if (this.missionComplete) return;
      const st = this.getCurrentStep();
      if (st && this.phase === "prompt" && this.beacon) {
        // Auto-execute the required order briefly then advance
        this.sim.issueOrder("alpha1", st.reqAction, {
          x: this.beacon.x,
          y: this.beacon.y,
          enemyId: this.beacon.enemyId || null
        });
      }
      this.enterStep(this.stepIndex + 1);
    }

    update(dt) {
      if (this.missionComplete || this.sim.paused) return;
      const st = this.getCurrentStep();
      if (!st) return;

      // The heavy repeater marched in from the east edge; once on the ridge it opens up.
      if (this.mgMarchingToRidge) {
        const mg = this.sim.getSquad("opfor_mg");
        if (!mg || !mg.alive) {
          this.mgMarchingToRidge = false;
        } else if (mg.action === "move" && global.CL4Sim.dist(mg.x, mg.y, 640, 345) < 18) {
          this.mgMarchingToRidge = false;
          this.sim.issueOrder("opfor_mg", "suppress", { x: 432, y: 300, enemyId: "alpha1" });
        }
      }

      this.updateAlliedPush();

      if (this.phase === "staging" && st.id === "ambush") {
        const br = this.sim.getSquad("opfor_breach");
        if (br && br.alive && global.CL4Sim.dist(br.x, br.y, 458, 300) > 120) {
          if (br.action !== "move" || global.CL4Sim.dist(br.tx, br.ty, 500, 320) > 30) {
            this.sim.issueOrder("opfor_breach", "move", { x: 500, y: 320 });
          }
        }
      }

      if (this.phase === "staging") {
        this.stageTimer += dt * this.sim.speed;
        const ready = !st.readyToPrompt || st.readyToPrompt() || this.stageTimer >= 40;
        if (ready) {
          this.phase = "prompt";
          st.setup();
          this.captainTag = st.tagOrder;
          this.captainIsBehavior = false;
          this.captainText = st.prompt;
          if (st.id === "suppress") {
            const mg = this.sim.getSquad("opfor_mg");
            if (!mg || !mg.alive) {
              const mid = this.midMapEnemies()[0];
              if (mid) this.beacon = { x: mid.x, y: mid.y, r: 46, label: "SUPPRESS", kind: "enemy", enemyId: mid.id };
              this.captainText = "Pin the remaining OpFor in the center so Bravo and Charlie can push up. Order <strong>Suppress</strong>.";
            }
          }
          if (global.CL4Audio) global.CL4Audio.playComms();
          this.notify(true);
        }
      }

      if (this.phase === "observing") {
        this.observeTimer += dt * this.sim.speed;
        if (st.checkDone(dt)) {
          this.enterStep(this.stepIndex + 1);
        }
      }
    }

    notify(flashCaptain) {
      if (this.onUiChange) {
        this.onUiChange({
          stepIndex: this.stepIndex,
          totalSteps: this.steps.length,
          act: this.getCurrentStep() ? this.getCurrentStep().act : "COMPLETE",
          unlockedActions: this.unlockedActions,
          recommendedAction: this.phase === "prompt" && this.getCurrentStep() ? this.getCurrentStep().reqAction : null,
          captainTag: this.captainTag,
          captainIsBehavior: this.captainIsBehavior,
          captainText: this.captainText,
          missionComplete: this.missionComplete,
          flashCaptain: !!flashCaptain
        });
      }
    }
  }

  global.CL4Script = {
    LevelSquadDirector
  };
})(window);
