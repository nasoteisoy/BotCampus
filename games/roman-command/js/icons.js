// Info Cards with inline SVG art, plain sentences, and Read Aloud copy
export const INFO_CARDS = {
  cohort: {
    id: "cohort",
    title: "Legionary Cohort (480 Men)",
    sentence: "A tight square of 480 Roman heavy foot soldiers marching slowly behind tall shields.",
    forYou: "Holds the line well and fights hard once their Courage crosses the engage line.",
    againstYou: "Regular men do not want to die—they hesitate near the enemy until a Leader or Brave unit encourages them.",
    svg: `<svg viewBox="0 0 220 96" width="200" height="88" xmlns="http://www.w3.org/2000/svg">
      <rect x="28" y="16" width="164" height="64" rx="8" fill="#1e3a5f" stroke="#3b82f6" stroke-width="3"/>
      <g fill="#b91c1c" stroke="#f5d08a" stroke-width="1">
        <rect x="42" y="26" width="16" height="20" rx="2"/><rect x="64" y="26" width="16" height="20" rx="2"/>
        <rect x="86" y="26" width="16" height="20" rx="2"/><rect x="108" y="26" width="16" height="20" rx="2"/>
        <rect x="130" y="26" width="16" height="20" rx="2"/><rect x="152" y="26" width="16" height="20" rx="2"/>
        <rect x="42" y="52" width="16" height="20" rx="2"/><rect x="64" y="52" width="16" height="20" rx="2"/>
        <rect x="86" y="52" width="16" height="20" rx="2"/><rect x="108" y="52" width="16" height="20" rx="2"/>
        <rect x="130" y="52" width="16" height="20" rx="2"/><rect x="152" y="52" width="16" height="20" rx="2"/>
      </g>
    </svg>`
  },
  brave: {
    id: "brave",
    title: "Brave Veterans & Eagle (300 Men)",
    sentence: "Battle-hardened Primus Pilus veterans and the Legion Eagle who charge into the gap first.",
    forYou: "High Courage lets them engage right away, inspiring nearby hesitating cohorts to surge in beside them.",
    againstYou: "If the Eagle cohort breaks, nearby Roman cohorts lose heart fast.",
    svg: `<svg viewBox="0 0 220 96" width="200" height="88" xmlns="http://www.w3.org/2000/svg">
      <rect x="34" y="18" width="152" height="60" rx="8" fill="#42310b" stroke="#eab308" stroke-width="3.5"/>
      <g fill="#991b1b" stroke="#fde047" stroke-width="1.3">
        <rect x="48" y="30" width="16" height="18" rx="2"/><rect x="70" y="30" width="16" height="18" rx="2"/>
        <rect x="134" y="30" width="16" height="18" rx="2"/><rect x="156" y="30" width="16" height="18" rx="2"/>
        <rect x="48" y="52" width="16" height="18" rx="2"/><rect x="70" y="52" width="16" height="18" rx="2"/>
        <rect x="134" y="52" width="16" height="18" rx="2"/><rect x="156" y="52" width="16" height="18" rx="2"/>
      </g>
      <circle cx="110" cy="48" r="18" fill="#eab308"/>
      <path d="M98 48 L110 35 L122 48 L114 48 L118 59 L110 54 L102 59 L106 48 Z" fill="#1f1606"/>
    </svg>`
  },
  cavalry: {
    id: "cavalry",
    title: "Cavalry Ala (160 Riders)",
    sentence: "Mounted horsemen who wheel around the flanks faster than foot squares.",
    forYou: "Crushes enemy archers and shatters enemy squares when hitting their side or rear.",
    againstYou: "Expensive to lose if they charge head-on into braced heavy infantry spears.",
    svg: `<svg viewBox="0 0 220 96" width="200" height="88" xmlns="http://www.w3.org/2000/svg">
      <rect x="34" y="18" width="152" height="60" rx="8" fill="#1b3454" stroke="#3b82f6" stroke-width="3"/>
      <g fill="#d6b485" stroke="#1e293b" stroke-width="1.5">
        <ellipse cx="72" cy="48" rx="18" ry="11"/><ellipse cx="112" cy="48" rx="18" ry="11"/><ellipse cx="152" cy="48" rx="18" ry="11"/>
      </g>
      <g fill="#3b82f6">
        <circle cx="72" cy="42" r="6"/><circle cx="112" cy="42" r="6"/><circle cx="152" cy="42" r="6"/>
      </g>
      <line x1="72" y1="36" x2="88" y2="20" stroke="#e2e8f0" stroke-width="2.5"/>
      <line x1="112" y1="36" x2="128" y2="20" stroke="#e2e8f0" stroke-width="2.5"/>
      <line x1="152" y1="36" x2="168" y2="20" stroke="#e2e8f0" stroke-width="2.5"/>
    </svg>`
  },
  archers: {
    id: "archers",
    title: "Archer Auxilia (140 Archers)",
    sentence: "Skirmish bowmen who loose volleys from behind or ahead of the heavy line.",
    forYou: "Arrow rain drains enemy Courage so their squares stall or waver before they hit you.",
    againstYou: "Very fragile in melee—keep enemy cavalry away from them.",
    svg: `<svg viewBox="0 0 220 96" width="200" height="88" xmlns="http://www.w3.org/2000/svg">
      <rect x="34" y="18" width="152" height="60" rx="8" fill="#1f3a2e" stroke="#22c55e" stroke-width="3"/>
      <path d="M72 68 Q94 48 72 28" fill="none" stroke="#eab308" stroke-width="3.5"/>
      <line x1="72" y1="28" x2="72" y2="68" stroke="#e5e7eb" stroke-width="1.5"/>
      <line x1="66" y1="48" x2="156" y2="48" stroke="#f8fafc" stroke-width="2.5"/>
      <polygon points="156,48 144,42 144,54" fill="#fde047"/>
    </svg>`
  },
  leader: {
    id: "leader",
    title: "Legate / Centurion Leader",
    sentence: "A brave mounted officer with a gold plume who rides directly to hesitant cohorts.",
    forYou: "Boosts Courage fast inside his gold aura so stalled squares finally lock shields and engage.",
    againstYou: "Small escort—do not leave him alone inside an enemy melee.",
    svg: `<svg viewBox="0 0 220 96" width="200" height="88" xmlns="http://www.w3.org/2000/svg">
      <circle cx="110" cy="48" r="36" fill="rgba(234,179,8,0.18)" stroke="#eab308" stroke-width="3" stroke-dasharray="6 4"/>
      <ellipse cx="110" cy="54" rx="22" ry="12" fill="#e5d5bc" stroke="#78350f" stroke-width="2"/>
      <circle cx="110" cy="40" r="9" fill="#eab308"/>
      <path d="M100 32 Q110 20 120 32" fill="#ef4444" stroke="#fde047" stroke-width="1.5"/>
    </svg>`
  },
  general: {
    id: "general",
    title: "You: The Roman General",
    sentence: "You command on a white horse far behind the front lines and send galloping messengers.",
    forYou: "Riding closer shortens messenger travel time and gives a huge Courage boost to nearby cohorts.",
    againstYou: "If enemy arrows or cavalry bring your horse down, the battle is lost.",
    svg: `<svg viewBox="0 0 220 96" width="200" height="88" xmlns="http://www.w3.org/2000/svg">
      <circle cx="110" cy="48" r="38" fill="rgba(59,130,246,0.2)" stroke="#3b82f6" stroke-width="3.5"/>
      <ellipse cx="110" cy="55" rx="24" ry="13" fill="#f8fafc" stroke="#475569" stroke-width="2"/>
      <path d="M98 46 L122 46 L116 32 L104 32 Z" fill="#2563eb"/>
      <circle cx="110" cy="29" r="7" fill="#fde047"/>
    </svg>`
  },
  messenger: {
    id: "messenger",
    title: "Galloping Messengers & Hesitation",
    sentence: "Orders never teleport—a blue rider gallops from your horse to the unit before it obeys.",
    forYou: "Plan ahead! Send Leaders or Brave units toward hesitant squares while messengers are riding.",
    againstYou: "Messengers take real time to cross the valley and can be slowed or unhorsed by enemy cavalry.",
    svg: `<svg viewBox="0 0 220 96" width="200" height="88" xmlns="http://www.w3.org/2000/svg">
      <line x1="36" y1="64" x2="184" y2="34" stroke="#3b82f6" stroke-width="3" stroke-dasharray="7 5"/>
      <circle cx="36" cy="64" r="10" fill="#f8fafc" stroke="#3b82f6" stroke-width="3"/>
      <ellipse cx="112" cy="49" rx="16" ry="9" fill="#93c5fd" stroke="#1d4ed8" stroke-width="2"/>
      <circle cx="114" cy="41" r="5" fill="#1d4ed8"/>
      <rect x="166" y="20" width="32" height="26" rx="4" fill="#1e3a5f" stroke="#22c55e" stroke-width="2.5"/>
    </svg>`
  },
  enemy: {
    id: "enemy",
    title: "Rival Army (10,000 Soldiers)",
    sentence: "Heavy enemy blocks, flank horsemen, and skirmishers marching down the valley.",
    forYou: "Enemy squares also hesitate! Hit them with arrows, Brave cohorts, and cavalry flanks to break them.",
    againstYou: "Their elite squares push hard in the center and their cavalry hunts your archers and messengers.",
    svg: `<svg viewBox="0 0 220 96" width="200" height="88" xmlns="http://www.w3.org/2000/svg">
      <rect x="34" y="18" width="152" height="60" rx="8" fill="#451a1a" stroke="#ef4444" stroke-width="3"/>
      <g fill="#991b1b" stroke="#fca5a5" stroke-width="1">
        <circle cx="64" cy="38" r="8"/><circle cx="94" cy="38" r="8"/><circle cx="124" cy="38" r="8"/><circle cx="154" cy="38" r="8"/>
        <circle cx="64" cy="60" r="8"/><circle cx="94" cy="60" r="8"/><circle cx="124" cy="60" r="8"/><circle cx="154" cy="60" r="8"/>
      </g>
    </svg>`
  }
};
