// Block Factory 3D - icons (inline SVG, no external files)
const S = (inner, vb = '0 0 32 32') => 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + vb + '">' + inner + '</svg>');
const cube = (top, left, right, extra = '') =>
  '<path d="M16 3 29 9.5 16 16 3 9.5Z" fill="' + top + '" stroke="#1d2433" stroke-width="1.4" stroke-linejoin="round"/>' +
  '<path d="M3 9.5 16 16v13L3 22.5Z" fill="' + left + '" stroke="#1d2433" stroke-width="1.4" stroke-linejoin="round"/>' +
  '<path d="M29 9.5 16 16v13l13-6.5Z" fill="' + right + '" stroke="#1d2433" stroke-width="1.4" stroke-linejoin="round"/>' + extra;

export const ICON = {
  wood: S(cube('#e0a868', '#b97a3e', '#94591f', '<path d="M6 14.5 13 18M6 18.5 13 22M20 18.5l6-3.5M20 22.5l6-3.5" stroke="#7a4818" stroke-width="1.2"/>')),
  stone: S(cube('#cdd2d8', '#9aa0a8', '#7b818a', '<path d="M4 16h11M10 16v6M16 22h12M22 16v6" stroke="#5d636c" stroke-width="1.2"/>')),
  metal: S(cube('#9fb8d6', '#5f7fa6', '#47638a', '<circle cx="8" cy="15" r="1.3" fill="#dfe8f2"/><circle cx="8" cy="21" r="1.3" fill="#dfe8f2"/><circle cx="24" cy="15" r="1.3" fill="#dfe8f2"/><circle cx="24" cy="21" r="1.3" fill="#dfe8f2"/>')),
  gear: S(cube('#f6d678', '#d9ad3e', '#b98c25', '<g transform="translate(16 9.6)"><circle r="4.2" fill="#8a6516"/><circle r="1.8" fill="#f6d678"/><path d="M-1.2-6h2.4v2h-2.4zM-1.2 4h2.4v2h-2.4zM-6-1.2v2.4h2v-2.4zM4-1.2v2.4h2v-2.4z" fill="#8a6516"/></g>')),
  engine: S(cube('#ffab66', '#e0702e', '#b8501c', '<rect x="6" y="17" width="7" height="6" rx="1" fill="#3a3f4a"/><rect x="19" y="17" width="7" height="6" rx="1" fill="#3a3f4a"/>')),
  place: S('<path d="M16 3 28 9v14l-12 6L4 23V9Z" fill="#bcdcff" stroke="#fff" stroke-width="2" stroke-dasharray="3 2"/><path d="M16 10v12M10 16h12" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'),
  remove: S('<path d="M16 3 28 9v14l-12 6L4 23V9Z" fill="#ffd0d0" stroke="#fff" stroke-width="2"/><path d="M11 11l10 10M21 11 11 21" stroke="#8e1b1b" stroke-width="3.2" stroke-linecap="round"/>'),
  harvest: S('<path d="M6 26 20 12" stroke="#8a5a2b" stroke-width="3.5" stroke-linecap="round"/><path d="M15 5c6-2 12 1 13 6-5 2-11 1-13-6Z" fill="#fff"/><path d="M15 5c-1 6 3 10 8 11" stroke="#dfe6ee" stroke-width="1.5" fill="none"/>'),
  mine: S('<path d="M5 27 19 13" stroke="#8a5a2b" stroke-width="3.5" stroke-linecap="round"/><path d="M11 9c5-5 12-5 17 0" stroke="#fff" stroke-width="3.5" fill="none" stroke-linecap="round"/><path d="M26 6l3 4-4 1Z" fill="#fff"/>'),
  drive: S('<circle cx="16" cy="16" r="12" fill="none" stroke="#fff" stroke-width="3"/><circle cx="16" cy="16" r="3.5" fill="#fff"/><path d="M16 19.5V28M12.8 14.5 5 11M19.2 14.5 27 11" stroke="#fff" stroke-width="3"/>'),
  exit: S('<path d="M14 5H6v22h8" fill="none" stroke="#fff" stroke-width="3"/><path d="M12 16h14M20 10l6 6-6 6" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'),
  boost: S('<path d="M18 2 6 18h8l-2 12 14-17h-8Z" fill="#3a2a00"/>'),
  honk: S('<path d="M4 12h6l9-6v20l-9-6H4Z" fill="#fff"/><path d="M23 11c2 3 2 7 0 10M26 8c4 5 4 11 0 16" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>'),
  blast: S('<path d="M16 2l3.5 8 8.5-3-3 8.5 7 3.5-7 3.5 3 8.5-8.5-3L16 30l-3.5-8-8.5 3 3-8.5L0 19l7-3.5-3-8.5 8.5 3Z" fill="#fff"/><circle cx="16" cy="19" r="4" fill="#e0482c"/>'),
  vehicle: S('<path d="M4 20v-4l3-6h14l4 6h3v4Z" fill="#3a2a00"/><circle cx="10" cy="22" r="3.5" fill="#3a2a00" stroke="#f7cf5a" stroke-width="1.5"/><circle cx="23" cy="22" r="3.5" fill="#3a2a00" stroke="#f7cf5a" stroke-width="1.5"/>'),
  book: S('<path d="M4 6c4-2 8-2 12 1 4-3 8-3 12-1v20c-4-2-8-2-12 1-4-3-8-3-12-1Z" fill="#fff6df" stroke="#3a2a00" stroke-width="2"/><path d="M16 7v20" stroke="#3a2a00" stroke-width="2"/>'),
  info: S('<circle cx="16" cy="16" r="13" fill="#2f7dff"/><circle cx="16" cy="9.5" r="2.2" fill="#fff"/><rect x="13.8" y="13.5" width="4.4" height="11" rx="2" fill="#fff"/>'),
  sound: S('<path d="M4 12h6l9-6v20l-9-6H4Z" fill="#2a3550"/><path d="M23 11c2 3 2 7 0 10M26 8c4 5 4 11 0 16" stroke="#2a3550" stroke-width="2.5" fill="none" stroke-linecap="round"/>'),
  muted: S('<path d="M4 12h6l9-6v20l-9-6H4Z" fill="#8a92a3"/><path d="M22 12l7 8M29 12l-7 8" stroke="#c22f2f" stroke-width="2.8" stroke-linecap="round"/>'),
  close: S('<path d="M9 9l14 14M23 9 9 23" stroke="#1d2433" stroke-width="3.4" stroke-linecap="round"/>'),
  speak: S('<path d="M3 12h6l8-6v20l-8-6H3Z" fill="#fff"/><path d="M21 11c2 3 2 7 0 10M25 7c4 5 4 13 0 18" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>'),
  play: S('<path d="M9 5l18 11L9 27Z" fill="#fff"/>'),
  reset: S('<path d="M7 16a9 9 0 1 0 3-6.7" fill="none" stroke="#fff" stroke-width="3"/><path d="M6 4v7h7" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/>'),
  tree: S('<rect x="14" y="20" width="4" height="9" fill="#7a4a22"/><path d="M16 2 26 16H6Z" fill="#3f9a45"/><path d="M16 9 28 24H4Z" fill="#2f7d38"/>'),
  rock: S('<path d="M4 24 8 12l8-6 9 4 3 14Z" fill="#a3a8b0" stroke="#5d636c" stroke-width="1.5"/><path d="M8 12l8 4 9-6M16 16l-2 8" stroke="#6d737c" stroke-width="1.3" fill="none"/>'),
  ore: S('<path d="M4 24 8 12l8-6 9 4 3 14Z" fill="#6f7682" stroke="#3f4550" stroke-width="1.5"/><path d="M12 14l3-3 3 3-3 4Z" fill="#e08a3c"/><path d="M19 18l2-2 2 2-2 3Z" fill="#f0b060"/>'),
  builder: S('<rect x="10" y="15" width="12" height="12" rx="3" fill="#2f7dff"/><circle cx="16" cy="10" r="5" fill="#f1c49a"/><path d="M9 8a7 5 0 0 1 14 0Z" fill="#f2c14e"/><rect x="8" y="7" width="16" height="2.5" rx="1" fill="#d9a425"/>'),
};
