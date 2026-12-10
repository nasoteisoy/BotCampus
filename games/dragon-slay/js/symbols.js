// symbols.js: small corner marks on every card face. Top-left = card kind, top-right = dragon type (heroes and leaders).
// One style: dark round badge, thin gold rim, bold filled glyph. Gold glyphs = monsters, cream = everything else.

const GLYPH = {
  // card kinds
  monster: '<path d="M12 3.6c-4.1 0-7 2.8-7 6.6 0 2.2 1 4 2.6 5.1v2.3c0 .9.7 1.6 1.6 1.6h5.6c.9 0 1.6-.7 1.6-1.6v-2.3c1.6-1.1 2.6-2.9 2.6-5.1 0-3.8-2.9-6.6-7-6.6zm-3 7.7a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6zm6 0a1.8 1.8 0 1 1 0-3.6 1.8 1.8 0 0 1 0 3.6zM12 13l1.2 2.2h-2.4z"/>',
  hero: '<path d="M4 13.6 9.2 11l3.4-5.4L14.4 2l.8 3 3.6.8-2.8 1.6 2.6 1.6-3.2.6c.6 1.8 0 3.8-1.8 4.8l-3.4 2-.4 3.2-1.8-2.2-2.8.6 1.2-2.6-1.6-1.6z"/>',
  leader: '<path d="M3.5 8.2 7.6 11l4.4-6 4.4 6 4.1-2.8-1.7 10.3H5.2z"/><rect x="5.2" y="18.8" width="13.6" height="2.2" rx=".6"/>',
  item: '<path d="M12 2.6 20 5.4v6c0 5-3.3 8.6-8 10-4.7-1.4-8-5-8-10v-6z"/>',
  magic: '<path d="M12 2.4c.6 4.6 3 7 7.6 7.6v4c-4.6.6-7 3-7.6 7.6h0c-.6-4.6-3-7-7.6-7.6v-4C9 9.4 11.4 7 12 2.4z"/>',
  mod: '<rect x="3.4" y="3.4" width="17.2" height="17.2" rx="3.2"/><circle class="hole" cx="8.2" cy="8.2" r="1.7"/><circle class="hole" cx="15.8" cy="8.2" r="1.7"/><circle class="hole" cx="12" cy="12" r="1.7"/><circle class="hole" cx="8.2" cy="15.8" r="1.7"/><circle class="hole" cx="15.8" cy="15.8" r="1.7"/>',
  challenge: '<path d="M4 3.5h3.2l12.3 14.2-2.3 2-12.3-14.2z"/><path d="M20 3.5h-3.2L4.5 17.7l2.3 2 12.3-14.2z"/><path d="M2.6 19.4 5 17.2l1.8 2-2.4 2.2zM21.4 19.4 19 17.2l-1.8 2 2.4 2.2z"/>',
  // dragon types (body shape)
  wyrm: '<path d="M12 2.8c5 0 9 3.4 9 7.8 0 3-2.2 5.2-5 5.2-2.2 0-3.8-1.4-3.8-3.2 0-1.4 1-2.4 2.2-2.4.8 0 1.4.4 1.7 1l-1.5.6c.3.6.9.9 1.6.9 1.2 0 2.2-1.1 2.2-2.6 0-2.8-2.6-5-6.4-5s-6.4 2.2-6.4 5c0 3.6 3.6 6.3 8.6 6.3 1.6 0 3-.3 4.2-.8l.8 2.4c-1.5.7-3.2 1-5 1C6.6 19 2.4 14.8 2.4 10.6c0-4.4 4-7.8 9.6-7.8z"/>',
  hydra: '<path d="M2.6 3.4c2.2-.4 4 .8 4.2 2.8l-1.6-.4c1.6 2.4 2 4.6 1.6 6.6h2.4c0-2.4.2-4.6.8-6.6l-1.6.2C9 4.2 10.4 3 12 3s3 1.2 3.6 3l-1.6-.2c.6 2 .8 4.2.8 6.6h2.4c-.4-2-.0-4.2 1.6-6.6l-1.6.4C17.4 4.2 19.2 3 21.4 3.4c-1.4 2.2-2 4.6-1.8 7.4.1 1.6.6 3 1.2 4.2-1.4 3.6-4.4 5.8-8.8 5.8s-7.4-2.2-8.8-5.8c.6-1.2 1.1-2.6 1.2-4.2.2-2.8-.4-5.2-1.8-7.4z"/><circle class="hole" cx="4.4" cy="4.8" r=".8"/><circle class="hole" cx="12" cy="4.6" r=".8"/><circle class="hole" cx="19.6" cy="4.8" r=".8"/>',
  wyvern: '<path d="M1.6 5.2c3.6-.8 7 .4 9.2 3.2L12 6.6l1.2 1.8c2.2-2.8 5.6-4 9.2-3.2-1.2 3.6-3.6 6-6.6 7l1.2 1.6-1.8-.4-.6 3.4 1.2 2.8-2.2.8-1-2.6h-1.2l-1 2.6-2.2-.8 1.2-2.8-.6-3.4-1.8.4 1.2-1.6C5.2 11.2 2.8 8.8 1.6 5.2z"/><path d="M12 2.4 13.8 5.4h-3.6z"/>',
  amph: '<path d="M2.4 4.2c3.6-.6 7 .8 9 3.6 1-1 2.4-1.6 3.8-1.6l3.6-.2-2 1.8c1.8.6 3 2.2 3 4.2 0 3.8-3.6 7-8.2 7.8l.4-2.6c3-.6 5.2-2.4 5.2-4.8 0-1.6-1.2-2.8-3-2.8-2.6 0-4.8 2.2-5.4 5.2-.4 2 .2 3.8 1.6 5l-2.4 1.4c-2.2-1.8-3.2-4.6-2.6-7.6.3-1.6 1-3 2-4.2C6 7.6 4.2 6 2.4 4.2z"/>',
  drake: '<path d="M2.2 11.2c0-2.6 2.6-4.6 6.2-4.6h5.4l3-2.6 3.6 1.2-1.2 2 2 1.4-2.6 1.2c-.4 1.6-1.2 2.8-2.4 3.6v4.4h-2.6v-3.2H8.4v3.2H5.8v-3.6c-2.2-.4-3.6-1.6-3.6-3z"/><path d="M2.6 10.4.8 8.6l2.8.4z"/>',
  lung: '<path d="M17.6 3.2c2.2-.6 4.2.6 4.4 2.6l-2.2-.6.8 1.6c-1.6.2-2.6-.4-3-1.6-.6 1.4-1.6 2.4-3 3 3.6.6 6 3.2 6 6.4 0 3.8-3.8 6.8-8.6 6.8S3.4 18.4 3.4 14.6c0-2 1-3.6 2.8-4.6l.8 2.2c-1 .7-1.6 1.6-1.6 2.6 0 2 2.6 3.6 6.6 3.6s6.6-1.6 6.6-3.6c0-2.2-2.6-3.8-6.4-3.8h-1.4l1-2.4c2.2-.6 4-2 4.8-4z"/><path d="M21.8 8.2c1 .8 1.4 2 .8 3.2l-1.6-1z"/>',
  coatl: '<path d="M20.2 2.6 23 4.6l-3.2 1 2.6 2.2-3.4.2c1 2.4.6 5-1.2 6.8-2.2 2.2-5.6 2.6-8.4 1.2l2.2-1.4c1.6.6 3.4.2 4.4-1 .9-1.2.6-2.8-.8-3.6l-3.6 3.2c-2.2 2-4 4.4-5 7.2l-2.8-.8c1.2-3.4 3.4-6.4 6.2-8.8l3.4-3c1.8-1.6 4-2.8 6.4-3.4z"/>',
};
export const KIND_WORD = { monster: 'Monster', hero: 'Dragon hero', leader: 'Leader', item: 'Gear', magic: 'Magic', mod: 'Dice card', challenge: 'Challenge' };
export const TYPE_WORD = { wyrm: 'Wyrm', hydra: 'Hydra', wyvern: 'Wyvern', amph: 'Amphiptere', drake: 'Drake', lung: 'Lung', coatl: 'Coatl' };

export function badge(name, cls = '') {
  return '<span class="sym ' + cls + (name === 'monster' ? ' gold' : '') + '" data-sym="' + name + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + (GLYPH[name] || '') + '</svg></span>';
}
// HTML for the corner marks of a card definition (def from rules.js).
export function cornerMarks(d) {
  const kind = d.type === 'leader' ? 'leader' : d.type;
  let s = badge(kind, 'k');
  if (d.cls && (d.type === 'hero' || d.type === 'leader')) s += badge(d.cls, 't');
  return s;
}
export const kindOf = (d) => KIND_WORD[d.type === 'leader' ? 'leader' : d.type] || '';
