// icons.js — eigenes SVG-Icon-Set (keine Emojis, keine Spielgrafiken: die
// Kartenbilder von Wizard101 sind urheberrechtlich geschützt). 24×24-Raster,
// Striche in currentColor. icon(name) liefert Markup, unbekannt ⇒ ''.

const S = (d) => `<path d="${d}"/>`;
const ICONS = {
  // Schulen
  fire: S('M12 3c1 3 4 4.5 4 8.5A4 4 0 0 1 8 11.5c0-1.5.7-2.5 1.5-3.2C9.6 10 10.5 11 11.5 11 10.5 8 11 5 12 3z') + S('M12 21a6 6 0 0 0 6-6'),
  ice: S('M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9') + S('M10 4.5 12 6l2-1.5M10 19.5 12 18l2 1.5'),
  storm: S('M13 3 6 13h5l-1 8 7-10h-5l1-8z'),
  myth: S('M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6S2.5 12 2.5 12z') + '<circle cx="12" cy="12" r="2.5"/>',
  life: S('M5 19C5 10 11 5 19 5c0 8-5 14-14 14z') + S('M5 19 13 11'),
  death: S('M12 3a7 7 0 0 0-7 7c0 2.5 1.2 4 2.5 5v3h9v-3c1.3-1 2.5-2.5 2.5-5a7 7 0 0 0-7-7z') + '<circle cx="9.5" cy="10.5" r="1.3"/><circle cx="14.5" cy="10.5" r="1.3"/>' + S('M10 18v2M14 18v2'),
  balance: S('M12 4v16M7 20h10M5 7h14') + S('M5 7l-2.5 6h5L5 7zM19 7l-2.5 6h5L19 7z'),
  sun: '<circle cx="12" cy="12" r="4"/>' + S('M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8'),
  moon: S('M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z'),
  star: S('M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6L3.4 9.3l6-.7L12 3z'),
  shadow: S('M12 3c-5 3-6 9-3 14 1.5 2.5 4.5 4 7 4-3-2-4.5-5-4.5-8.5S13 6 12 3z') + S('M16 6c2 2 3 4.5 3 7'),
  any: '<circle cx="12" cy="12" r="8.5"/>' + S('M3.5 12h17M12 3.5c3 3 3 14 0 17M12 3.5c-3 3-3 14 0 17'),
  // Oberfläche
  user: '<circle cx="12" cy="8" r="4"/>' + S('M4 21c1-4 4.5-6 8-6s7 2 8 6'),
  gear: S('M19.03 10.43 L21.53 10.85 L21.53 13.15 L19.03 13.57 L18.08 15.86 L19.55 17.93 L17.93 19.55 L15.86 18.08 L13.57 19.03 L13.15 21.53 L10.85 21.53 L10.43 19.03 L8.14 18.08 L6.07 19.55 L4.45 17.93 L5.92 15.86 L4.97 13.57 L2.47 13.15 L2.47 10.85 L4.97 10.43 L5.92 8.14 L4.45 6.07 L6.07 4.45 L8.14 5.92 L10.43 4.97 L10.85 2.47 L13.15 2.47 L13.57 4.97 L15.86 5.92 L17.93 4.45 L19.55 6.07 L18.08 8.14 Z') + '<circle cx="12" cy="12" r="3.2"/>',
  plus: S('M12 5v14M5 12h14'),
  x: S('M6 6l12 12M18 6 6 18'),
  grip: S('M5 8h14M5 12h14M5 16h14'),
  pierce: S('M3 21 15 9M11 5l8 0 0 8M15 9l4-4') + S('M9.5 7.5l2 2M7.5 9.5l2 2'),
  search: '<circle cx="11" cy="11" r="6.5"/>' + S('M16 16l4.5 4.5'),
  chevron: S('M9 6l6 6-6 6'),
  back: S('M15 6l-6 6 6 6'),
  trash: S('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13'),
  download: S('M12 4v11M7 10l5 5 5-5M4 20h16'),
  upload: S('M12 20V9M7 14l5-5 5 5M4 4h16'),
  info: '<circle cx="12" cy="12" r="9"/>' + S('M12 11v6M12 7.5v.5'),
  refresh: S('M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5'),
  sword: S('M14.5 4H20v5.5L10 19.5 6 21l1.5-4L14.5 4zM5 15l4 4M3 21l3-3'),
  shield: S('M12 3l8 3v6c0 4.5-3.5 8-8 9-4.5-1-8-4.5-8-9V6l8-3z'),
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/>' + S('M3.5 12h17'),
  heart: S('M12 20s-7.5-4.5-7.5-10A4.3 4.3 0 0 1 12 7.5 4.3 4.3 0 0 1 19.5 10C19.5 15.5 12 20 12 20z'),
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/>' + S('M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3'),
  pip: '<circle cx="12" cy="12" r="5"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/>' + S('M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M6 13.5h.01M18 13.5h.01M9 14.5h6'),
  image: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="9.5" cy="9.5" r="1.6"/>' + S('M20 15l-4.5-4.5L6 20'),
  edit: S('M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4'),
  list: S('M8 6h12M8 12h12M8 18h12M4 6h.5M4 12h.5M4 18h.5'),
  sparkle: S('M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6'),
};

export const ICON_NAMES = Object.keys(ICONS);
export function hasIcon(n) { return Object.prototype.hasOwnProperty.call(ICONS, n); }
export function icon(name, { size = 20, cls = '' } = {}) {
  if (!hasIcon(name)) return '';
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
}
