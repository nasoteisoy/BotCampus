// Deterministic level generator, module solvers, rulebook HTML, and clarity cards
(function () {
  const COLORS = ["red", "blue", "green", "yellow", "white"];
  const FOUR_COLORS = ["red", "blue", "green", "yellow"];
  const TONE_TYPES = ["LOW", "MID", "HIGH", "PULSE"];
  const BTN_LABELS = ["HOLD", "ABORT", "DETONATE", "PRESS"];
  const DIRS = ["N", "E", "S", "W"];

  // Mulberry32 deterministic PRNG
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pick(rng, arr) {
    return arr[Math.floor(rng() * arr.length)];
  }

  function shuffle(rng, arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // ---- SOLVERS (Exact match with Expert Rulebook!) ----
  function solveWires(wires, serial) {
    const lastDigit = parseInt(serial[serial.length - 1], 10);
    const isOdd = lastDigit % 2 === 1;
    const count = (c) => wires.filter((w) => w === c).length;
    const lastIndex = (c) => wires.lastIndexOf(c);
    const n = wires.length;

    if (n === 4) {
      if (count("red") > 1 && isOdd) return lastIndex("red");
      if (wires[n - 1] === "yellow" && count("red") === 0) return 0;
      if (count("blue") === 1) return 0;
      if (count("yellow") > 1) return 3;
      return 1;
    }
    if (n === 5) {
      if (wires[n - 1] === "green" && isOdd) return 3;
      if (count("red") === 1 && count("yellow") > 1) return 0;
      if (count("green") === 0) return 1;
      if (count("blue") > 1) return lastIndex("blue");
      return 2;
    }
    // 6 wires
    if (count("yellow") === 0 && isOdd) return 2;
    if (count("yellow") === 1 && count("white") > 1) return 3;
    if (count("red") === 0) return 5;
    if (count("green") > 1) return 1;
    return 4;
  }

  function solveButton(btn, batteries) {
    let action = "hold";
    if (btn.color === "blue" && btn.label === "ABORT") action = "hold";
    else if (batteries > 1 && btn.label === "DETONATE") action = "tap";
    else if (btn.color === "red" && btn.label === "HOLD") action = "tap";
    else if (btn.color === "yellow") action = "hold";
    else action = "hold";

    const stripDigits = { blue: "4", yellow: "5", red: "1", green: "2", white: "7" };
    return {
      action,
      releaseDigit: stripDigits[btn.stripColor] || "1"
    };
  }

  const TONE_MAP = {
    red:    { LOW: "A", MID: "C", HIGH: "B", PULSE: "D" },
    blue:   { LOW: "B", MID: "A", HIGH: "D", PULSE: "C" },
    green:  { LOW: "C", MID: "D", HIGH: "A", PULSE: "B" },
    yellow: { LOW: "D", MID: "B", HIGH: "C", PULSE: "A" },
  };

  function solveTones(tonesMod) {
    const row = TONE_MAP[tonesMod.modeColor];
    return tonesMod.sequence.map((t) => row[t]);
  }

  function solveSwitches(leds, serial, batteries) {
    const firstChar = serial[0].toUpperCase();
    const isEarly = firstChar >= "A" && firstChar <= "M";
    const earlyMap = { red: true, blue: false, green: true, yellow: false };
    const lateMap  = { red: false, blue: true, green: true, yellow: true };
    const table = isEarly ? earlyMap : lateMap;
    const target = leds.map((c) => table[c]);
    if (batteries >= 3) {
      target[3] = !target[3];
    }
    return target;
  }

  function solveDial(dialMod, serial, batteries) {
    const lastDigit = parseInt(serial[serial.length - 1], 10);
    const isOdd = lastDigit % 2 === 1;
    let targetColor = "blue";
    if (batteries === 1) targetColor = isOdd ? "green" : "blue";
    else if (batteries === 2) targetColor = isOdd ? "red" : "yellow";
    else if (batteries === 3) targetColor = isOdd ? "blue" : "green";
    else targetColor = isOdd ? "yellow" : "red";

    const dir = Object.keys(dialMod.zones).find((d) => dialMod.zones[d] === targetColor) || "N";
    return { targetColor, targetDir: dir };
  }

  // ---- LEVEL GENERATOR ----
  function generateLevel(levelNum, seedOverride) {
    const level = Math.max(1, parseInt(levelNum, 10) || 1);
    const seed = seedOverride != null ? seedOverride : (level * 7919 + 1337);
    const rng = mulberry32(seed);

    const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    const digits = "0123456789";
    const serial =
      pick(rng, letters) +
      pick(rng, digits) +
      "-" +
      pick(rng, digits) +
      pick(rng, letters) +
      pick(rng, digits);
    const batteries = Math.floor(rng() * 4) + 1;

    const baseTimers = { 1: 150, 2: 180, 3: 210, 4: 240, 5: 270 };
    const timerSec = level <= 5 ? baseTimers[level] : Math.max(150, 270 - (level - 5) * 20);

    const wireCount = level === 1 ? 4 : level <= 4 ? 5 : 6;
    const wiresColors = [];
    for (let i = 0; i < wireCount; i++) {
      wiresColors.push(pick(rng, COLORS));
    }

    const modules = {};
    const moduleOrder = [];

    // 1. Wires (Level 1+)
    moduleOrder.push("wires");
    modules.wires = {
      type: "wires",
      solved: false,
      wires: wiresColors,
      cut: wiresColors.map(() => false),
      targetIndex: solveWires(wiresColors, serial),
    };

    // 2. Big Button (Level 2+)
    if (level >= 2) {
      const btnObj = {
        type: "button",
        solved: false,
        color: pick(rng, COLORS),
        label: pick(rng, BTN_LABELS),
        stripColor: pick(rng, COLORS),
        holding: false,
      };
      const sol = solveButton(btnObj, batteries);
      btnObj.expectedAction = sol.action;
      btnObj.releaseDigit = sol.releaseDigit;
      moduleOrder.push("button");
      modules.button = btnObj;
    }

    // 3. Audio Tone Keypad
    if (level >= 3) {
      const tonesObj = {
        type: "tones",
        solved: false,
        modeColor: pick(rng, FOUR_COLORS),
        sequence: [pick(rng, TONE_TYPES), pick(rng, TONE_TYPES), pick(rng, TONE_TYPES)],
        entered: [],
      };
      tonesObj.expectedCode = solveTones(tonesObj);
      moduleOrder.push("tones");
      modules.tones = tonesObj;
    }

    // 4. Toggle Switches
    if (level >= 4) {
      const leds = [
        pick(rng, FOUR_COLORS),
        pick(rng, FOUR_COLORS),
        pick(rng, FOUR_COLORS),
        pick(rng, FOUR_COLORS),
      ];
      moduleOrder.push("switches");
      modules.switches = {
        type: "switches",
        solved: false,
        leds,
        states: [false, false, false, false],
        expectedStates: solveSwitches(leds, serial, batteries),
      };
    }

    // 5. Pressure Dial
    if (level >= 5) {
      const perm = shuffle(rng, FOUR_COLORS);
      const zones = { N: perm[0], E: perm[1], S: perm[2], W: perm[3] };
      const dialObj = {
        type: "dial",
        solved: false,
        zones,
        pointerIndex: 0,
      };
      const sol = solveDial(dialObj, serial, batteries);
      dialObj.targetColor = sol.targetColor;
      dialObj.targetDir = sol.targetDir;
      moduleOrder.push("dial");
      modules.dial = dialObj;
    }

    return {
      level,
      seed,
      serial,
      batteries,
      timerSec,
      remainingSec: timerSec,
      strikes: 0,
      maxStrikes: 3,
      status: "playing",
      moduleOrder,
      modules,
      pointedModule: null,
      signals: [],
    };
  }

  // ---- EXPERT RULEBOOK HTML (Exact match with solvers above) ----
  const dot = (c) => '<span class="color-dot dot-' + c + '"></span><strong>' + c[0].toUpperCase() + c.slice(1) + "</strong>";

  const MANUAL_HTML = {
    wiresByCount: {
      4: [
        '<div class="rule-section">',
        '<h4>4 Wires — First Matching Rule Wins</h4>',
        '<div class="rule-row">1. More than 1 ' + dot("red") + ' wire AND Serial ends in <strong>Odd</strong> → Cut the <strong>last Red wire</strong>.</div>',
        '<div class="rule-row">2. <strong>Last wire</strong> is ' + dot("yellow") + ' AND <strong>no Red wires</strong> → Cut <strong>Wire #1</strong>.</div>',
        '<div class="rule-row">3. Exactly <strong>1 ' + dot("blue") + '</strong> wire → Cut <strong>Wire #1</strong>.</div>',
        '<div class="rule-row">4. More than 1 ' + dot("yellow") + ' wire → Cut <strong>Wire #4</strong>.</div>',
        '<div class="rule-row">5. Otherwise → Cut <strong>Wire #2</strong>.</div>',
        '</div>'
      ].join(""),
      5: [
        '<div class="rule-section">',
        '<h4>5 Wires — First Matching Rule Wins</h4>',
        '<div class="rule-row">1. <strong>Last wire</strong> is ' + dot("green") + ' AND Serial ends in <strong>Odd</strong> → Cut <strong>Wire #4</strong>.</div>',
        '<div class="rule-row">2. Exactly <strong>1 ' + dot("red") + '</strong> wire AND more than 1 ' + dot("yellow") + ' → Cut <strong>Wire #1</strong>.</div>',
        '<div class="rule-row">3. <strong>No ' + dot("green") + '</strong> wires → Cut <strong>Wire #2</strong>.</div>',
        '<div class="rule-row">4. More than 1 ' + dot("blue") + ' wire → Cut the <strong>last Blue wire</strong>.</div>',
        '<div class="rule-row">5. Otherwise → Cut <strong>Wire #3</strong>.</div>',
        '</div>'
      ].join(""),
      6: [
        '<div class="rule-section">',
        '<h4>6 Wires — First Matching Rule Wins</h4>',
        '<div class="rule-row">1. <strong>No ' + dot("yellow") + '</strong> wires AND Serial ends in <strong>Odd</strong> → Cut <strong>Wire #3</strong>.</div>',
        '<div class="rule-row">2. Exactly <strong>1 ' + dot("yellow") + '</strong> AND more than 1 ' + dot("white") + ' → Cut <strong>Wire #4</strong>.</div>',
        '<div class="rule-row">3. <strong>No ' + dot("red") + '</strong> wires → Cut <strong>Wire #6</strong>.</div>',
        '<div class="rule-row">4. More than 1 ' + dot("green") + ' wire → Cut <strong>Wire #2</strong>.</div>',
        '<div class="rule-row">5. Otherwise → Cut <strong>Wire #5</strong>.</div>',
        '</div>'
      ].join(""),
    },
    button: [
      '<div class="rule-section">',
      '<h4>Step 1: Quick Tap or Press &amp; Hold?</h4>',
      '<div class="rule-row">1. ' + dot("blue") + ' button saying <strong>ABORT</strong> → <strong>HOLD</strong>.</div>',
      '<div class="rule-row">2. More than <strong>1 Battery</strong> AND says <strong>DETONATE</strong> → <strong>QUICK TAP</strong>.</div>',
      '<div class="rule-row">3. ' + dot("red") + ' button saying <strong>HOLD</strong> → <strong>QUICK TAP</strong>.</div>',
      '<div class="rule-row">4. ' + dot("yellow") + ' button → <strong>HOLD</strong>.</div>',
      '<div class="rule-row">5. Otherwise → <strong>HOLD</strong>.</div>',
      '</div>',
      '<div class="rule-section">',
      '<h4>Step 2: If Holding — Check Colored LED Strip</h4>',
      '<div class="rule-row">Have Defuser release when the countdown timer shows this digit anywhere in <strong>MM:SS</strong>:</div>',
      '<div class="rule-row">' + dot("blue") + ' Strip → Release on <strong>4</strong></div>',
      '<div class="rule-row">' + dot("yellow") + ' Strip → Release on <strong>5</strong></div>',
      '<div class="rule-row">' + dot("red") + ' Strip → Release on <strong>1</strong></div>',
      '<div class="rule-row">' + dot("green") + ' Strip → Release on <strong>2</strong></div>',
      '<div class="rule-row">' + dot("white") + ' Strip → Release on <strong>7</strong></div>',
      '</div>',
    ].join(""),
    tones: [
      '<div class="rule-section">',
      '<h4>Audio Tone Keypad</h4>',
      '<div class="rule-row">Spotter plays the 3-note tone cue and checks the <strong>Mode LED color</strong>. Map each note to keypad letter <strong>A–D</strong>:</div>',
      '<table class="rule-table"><thead><tr><th>Mode LED</th><th>LOW</th><th>MID</th><th>HIGH</th><th>PULSE</th></tr></thead><tbody>',
      '<tr><td>' + dot("red") + '</td><td><strong>A</strong></td><td><strong>C</strong></td><td><strong>B</strong></td><td><strong>D</strong></td></tr>',
      '<tr><td>' + dot("blue") + '</td><td><strong>B</strong></td><td><strong>A</strong></td><td><strong>D</strong></td><td><strong>C</strong></td></tr>',
      '<tr><td>' + dot("green") + '</td><td><strong>C</strong></td><td><strong>D</strong></td><td><strong>A</strong></td><td><strong>B</strong></td></tr>',
      '<tr><td>' + dot("yellow") + '</td><td><strong>D</strong></td><td><strong>B</strong></td><td><strong>C</strong></td><td><strong>A</strong></td></tr>',
      '</tbody></table></div>',
    ].join(""),
    switches: [
      '<div class="rule-section">',
      '<h4>Toggle Switches</h4>',
      '<div class="rule-row">Check the <strong>First Letter of the Serial #</strong>:</div>',
      '<div class="rule-row"><strong>Early (A–M):</strong> ' + dot("red") + ' = <strong>UP</strong> · ' + dot("blue") + ' = <strong>DOWN</strong> · ' + dot("green") + ' = <strong>UP</strong> · ' + dot("yellow") + ' = <strong>DOWN</strong></div>',
      '<div class="rule-row"><strong>Late (N–Z):</strong> ' + dot("red") + ' = <strong>DOWN</strong> · ' + dot("blue") + ' = <strong>UP</strong> · ' + dot("green") + ' = <strong>UP</strong> · ' + dot("yellow") + ' = <strong>UP</strong></div>',
      '<div class="rule-row"><strong>Battery Override:</strong> If there are <strong>3 or more Batteries</strong>, flip <strong>Switch #4</strong> to the opposite state!</div>',
      '<div class="rule-row">When all 4 switches match, Defuser taps <strong>ARM</strong>.</div>',
      '</div>',
    ].join(""),
    dial: [
      '<div class="rule-section">',
      '<h4>Pressure Dial</h4>',
      '<div class="rule-row">Find the target <strong>Zone Color</strong> using <strong>Batteries</strong> + <strong>Serial last digit (Even / Odd)</strong>:</div>',
      '<table class="rule-table"><thead><tr><th>Batteries</th><th>Serial EVEN</th><th>Serial ODD</th></tr></thead><tbody>',
      '<tr><td><strong>1 Battery</strong></td><td>' + dot("blue") + '</td><td>' + dot("green") + '</td></tr>',
      '<tr><td><strong>2 Batteries</strong></td><td>' + dot("yellow") + '</td><td>' + dot("red") + '</td></tr>',
      '<tr><td><strong>3 Batteries</strong></td><td>' + dot("green") + '</td><td>' + dot("blue") + '</td></tr>',
      '<tr><td><strong>4 Batteries</strong></td><td>' + dot("red") + '</td><td>' + dot("yellow") + '</td></tr>',
      '</tbody></table>',
      '<div class="rule-row" style="margin-top:6px">Defuser rotates the needle to that zone compass direction (<strong>N / E / S / W</strong>) and taps <strong>LOCK</strong>.</div>',
      '</div>',
    ].join(""),
  };

  // ---- CLARITY CARDS ----
  const INFO_CARDS = {
    "role-defuser": {
      icon: "🖐️",
      title: "Defuser (Hands · Black & White)",
      tag: "Interactive Role",
      sentence: "You are the only player who can touch the bomb, but your screen is strictly black and white.",
      effect: "Good for you: You can cut wires, press buttons, flip switches, and hear your Spotter. Watch out: You cannot see colors or the rulebook — ask before acting!",
    },
    "role-spotter": {
      icon: "👁️",
      title: "Spotter (Eyes & Ears · Color + Audio)",
      tag: "Observer Role",
      sentence: "You see the bomb in full color and hear its tone cues, but you cannot touch controls or hear teammates.",
      effect: "Good for you: Call out wire colors, button colors, LED strips, and audio tones to the Defuser, and watch the Expert's silent signal strip at the top.",
    },
    "role-expert": {
      icon: "📘",
      title: "Expert (Silent · Rulebook + Signals)",
      tag: "Silent Role",
      sentence: "You hold the complete defusal rulebook, but you cannot talk or see the bomb.",
      effect: "Good for you: Tap the Non-Verbal Signal Pad to flash YES, NO, WAIT, numbers, and module highlights live on the Spotter's screen.",
    },
    "meta-serial": {
      icon: "🏷️",
      title: "Bomb Serial Number",
      tag: "Chassis Info",
      sentence: "This metal stamp shows the bomb's starting letter (A–Z) and ending digit (0–9).",
      effect: "Used by Wires (odd/even last digit), Toggle Switches (A–M vs N–Z first letter), and Pressure Dial (even/odd last digit).",
    },
    "meta-batteries": {
      icon: "🔋",
      title: "Battery Pack",
      tag: "Chassis Info",
      sentence: "Shows how many AA batteries (1 to 4) power this bomb.",
      effect: "Used by the Big Button (more than 1 battery), Toggle Switches (3+ batteries flips Switch #4), and Pressure Dial (exact battery count).",
    },
    "mod-wires": {
      icon: "⚡",
      title: "Colored Wires",
      tag: "Module · Level 1+",
      sentence: "Cut the single correct wire based on wire colors and the serial number.",
      effect: "Right wire turns the module LED green. Wrong wire triggers a red strike!",
    },
    "mod-button": {
      icon: "🔴",
      title: "The Big Button",
      tag: "Module · Level 2+",
      sentence: "Either quick-tap the button or press and hold it to light the colored LED strip.",
      effect: "When holding, Spotter checks the strip color and calls when to release on the matching timer digit. Wrong timing triggers a strike.",
    },
    "mod-tones": {
      icon: "🔊",
      title: "Audio Tone Keypad",
      tag: "Module · Level 3+",
      sentence: "Spotter plays a 3-note audio cue and checks the Mode LED color; Defuser enters the 3-letter code.",
      effect: "Matching all 3 letters solves the module. A wrong key resets the entry and adds a strike.",
    },
    "mod-switches": {
      icon: "🎚️",
      title: "Toggle Switches",
      tag: "Module · Level 4+",
      sentence: "Set all 4 switches UP or DOWN using the colored LEDs above them, then tap ARM.",
      effect: "Remember the Battery Override: 3 or more batteries flips Switch #4! Wrong pattern on ARM adds a strike.",
    },
    "mod-dial": {
      icon: "🧭",
      title: "Pressure Dial",
      tag: "Module · Level 5+",
      sentence: "Rotate the pointer to the compass direction (N, E, S, W) of the target colored zone, then tap LOCK.",
      effect: "Locking the right zone solves the module. Locking the wrong zone adds a strike.",
    },
  };

  function getManualHtml(tab) {
    if (tab === "wires") {
      // All three wire-count blocks stay visible. Expert matches by how many wires are on the bomb, not by level number.
      return [4, 5, 6].map((n) => MANUAL_HTML.wiresByCount[n] || "").join("");
    }
    return MANUAL_HTML[tab] || "";
  }

  window.BlindRules = {
    DIRS,
    generateLevel,
    solveWires,
    solveButton,
    solveTones,
    solveSwitches,
    solveDial,
    MANUAL_HTML,
    getManualHtml,
    INFO_CARDS,
  };
})();
