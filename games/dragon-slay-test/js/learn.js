// learn.js: two learning screens, "How to play" (picture-first sections with read-aloud) and "Card list" (every unique card by kind).
import { icon } from '../shared/icons.js';
import { DEFS, CLASS_INFO, CLASSES, cardText, needText } from './rules.js';
import { badge, cornerMarks, kindOf, TYPE_WORD } from './symbols.js';

const el = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const art = (d) => 'art/' + d.art + '.webp';
const byKey = (k) => DEFS[k];
const mini = (key, cls = '') => { const d = byKey(key); return '<div class="cd md ' + cls + '" style="--art:url(' + art(d) + ')">' + cornerMarks(d) + '</div>'; };
const dice = (a, b) => '<div class="lp-dice"><div class="die">' + pipsHtml(a) + '</div><div class="die">' + pipsHtml(b) + '</div></div>';
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const pipsHtml = (v) => Array.from({ length: 9 }, (_, i) => '<i style="visibility:' + (PIPS[v].includes(i) ? 'visible' : 'hidden') + '"></i>').join('');

const KIND_LEGEND = [
  ['monster', 'Monster', 'Slay it to win.'],
  ['hero', 'Dragon hero', 'Joins your party.'],
  ['leader', 'Leader', 'Leads your party.'],
  ['item', 'Gear', 'Goes on a dragon.'],
  ['magic', 'Magic', 'One-time spell.'],
  ['mod', 'Dice card', 'Changes a roll.'],
  ['challenge', 'Challenge', 'Stops a card.'],
];
function legendHtml() {
  const row = (n, word, txt) => '<div class="lg-row">' + badge(n) + '<b>' + word + '</b><span>' + txt + '</span></div>';
  return '<div class="lg-sub">Top-left corner: card kind</div><div class="lg-grid">' + KIND_LEGEND.map((x) => row(...x)).join('') + '</div>' +
    '<div class="lg-sub">Top-right corner: dragon type</div><div class="lg-grid">' + CLASSES.map((c) => row(c, TYPE_WORD[c], CLASS_INFO[c].body)).join('') + '</div>';
}

function sections() {
  const types = CLASSES.map((c) => '<div class="lp-type"><div class="cd md" style="--art:url(art/' + c + '.webp)">' + badge('hero', 'k') + badge(c, 't') + '</div><b>' + TYPE_WORD[c] + '</b><span>' + esc(CLASS_INFO[c].power) + '</span></div>').join('');
  return [
    { title: 'Goal', say: 'Win by slaying 3 monsters, or by having all 7 dragon types in your party. Your leader counts as one type.',
      pics: mini('m_troll') + mini('m_kraken') + mini('m_lich'),
      lines: [['goal', 'Slay 3 monsters.'], ['goal', 'Or have all 7 dragon types. Your leader counts.']] },
    { title: 'Your turn', say: 'You get 3 actions each turn. Draw a card costs 1. Play a card costs 1. Roll a dragon power costs 1. Attack a monster costs 2. Throw away your hand and draw 5 costs 3.',
      pics: '<div class="lp-gems"><i class="gem on"></i><i class="gem on"></i><i class="gem on"></i></div>',
      lines: [['', 'Draw a card · 1'], ['', 'Play a card · 1'], ['', 'Roll a dragon · 1'], ['', 'Attack a monster · 2'], ['', 'New hand of 5 · 3']] },
    { title: 'Dragon powers', say: 'When you play a dragon, you may roll it right away for free. Later, rolling a dragon already in your party costs 1 action. Roll two dice. If the total reaches the number on the card, its power works. Each dragon can roll once per turn, so a dragon you just played cannot roll again that turn.',
      pics: mini('h_hydra3') + dice(5, 4),
      lines: [['good', 'Reach the number: the power works.'], ['good', 'Play a dragon: free roll right away.'], ['', 'Roll a dragon already in your party: 1 action.'], ['', 'Each dragon rolls once per turn.']] },
    { title: 'Attacking monsters', say: 'Spend 2 actions to attack a monster. Your party must have the dragon types the monster needs. Roll two dice. Reach the gold slay number to slay it. A very low roll, at or under the hurt number, hurts you.',
      pics: mini('m_golem'),
      lines: [['', 'Needs: ' + needText(byKey('m_golem').need) + '.'], ['goal', 'Slay: 8 or more.'], ['bad', 'Hurt: 5 or less hurts you.']] },
    { title: 'Dice and challenge cards', say: 'Dice cards cost no action. Play one on any roll to add or take away. Challenge cards stop a card another player plays. You both roll two dice, and a tie stops the card.',
      pics: mini('x_m22') + mini('x_ch'),
      lines: [['', 'Dice card: add or take away on any roll.'], ['', 'Challenge: tie or win to stop their card.']] },
    { title: 'Dragon types', say: 'There are 7 dragon types. ' + CLASSES.map((c) => TYPE_WORD[c] + ': ' + CLASS_INFO[c].power).join(' '),
      pics: '', body: '<div class="lp-types">' + types + '</div>', lines: [] },
    { title: 'Card symbols', say: 'Every card has a small symbol in its top-left corner for its kind. Dragon heroes and leaders also have a dragon type symbol in the top-right corner.',
      pics: '', body: legendHtml(), lines: [] },
  ];
}

function screen(title, onClose) {
  const s = el('<div class="learn"><div class="learn-top"><button class="btn" data-back>' + icon('back', 20) + '<em>Back</em></button><h2>' + esc(title) + '</h2></div><div class="learn-body"></div></div>');
  s.querySelector('[data-back]').onclick = () => { s.remove(); onClose && onClose(); };
  document.body.append(s);
  return s;
}

export function openHowTo(onClose) {
  const s = screen('How to play', onClose), body = s.querySelector('.learn-body');
  for (const sec of sections()) {
    const box = el('<section class="lp-sec"><div class="lp-h"><h3>' + esc(sec.title) + '</h3><button class="speak" aria-label="Read aloud">' + icon('sound', 20) + '</button></div>' +
      (sec.pics ? '<div class="lp-pics">' + sec.pics + '</div>' : '') + (sec.body || '') +
      sec.lines.map(([c, t]) => '<p class="' + c + '">' + esc(t) + '</p>').join('') + '</section>');
    box.querySelector('.speak').onclick = () => { try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(sec.title + '. ' + sec.say)); } catch (e) { /* no speech */ } };
    body.append(box);
  }
  return s;
}

const GROUPS = [
  ['Leaders', (d) => d.type === 'leader'],
  ...CLASSES.map((c) => [TYPE_WORD[c] + ' heroes', (d) => d.type === 'hero' && d.cls === c]),
  ['Monsters', (d) => d.type === 'monster'],
  ['Gear', (d) => d.type === 'item'],
  ['Magic', (d) => d.type === 'magic'],
  ['Dice cards', (d) => d.type === 'mod'],
  ['Challenge', (d) => d.type === 'challenge'],
];
function oneLine(d) {
  const t = cardText(d);
  if (d.type === 'hero') return t.good;
  if (d.type === 'leader') return 'Counts as a ' + TYPE_WORD[d.cls] + '. Your ' + TYPE_WORD[d.cls] + ' dragons get +1.';
  if (d.type === 'monster') return 'Needs ' + needText(d.need) + '. Slay ' + d.win + '+, hurt ' + d.lose + ' or less.';
  if (d.type === 'mod') return 'Add +' + d.plus + ' or take away ' + d.minus + ' on any roll.';
  return t.good;
}
export function openCardList(openCard, onClose) {
  const s = screen('Card list', onClose), body = s.querySelector('.learn-body');
  const all = Object.values(DEFS);
  for (const [name, test] of GROUPS) {
    const list = all.filter(test); if (!list.length) continue;
    const g = el('<section class="cl-group"><h3>' + esc(name) + ' <small>' + list.length + '</small></h3><div class="cl-grid"></div></section>');
    const grid = g.querySelector('.cl-grid');
    for (const d of list) {
      const cell = el('<button class="cl-cell"><div class="cd lg" style="--art:url(' + art(d) + ')">' + cornerMarks(d) + '</div><b>' + esc(d.name) + '</b><span>' + esc(oneLine(d)) + '</span></button>');
      cell.onclick = () => openCard(d.key);
      grid.append(cell);
    }
    body.append(g);
  }
  return s;
}
