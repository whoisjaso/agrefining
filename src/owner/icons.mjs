/* AG Refining owner dashboard: the pictures. Simple, bold line drawings on a 48 grid.
   Big ones (item tiles) take a soft silver fill from CSS; small ones (buttons) are line only. */
const P = {
  // items
  sterling: '<ellipse cx="15" cy="13" rx="6.5" ry="8.5"/><path d="M15 21.5V43"/><path d="M27 5v10a5.5 5.5 0 0 0 11 0V5"/><path d="M32.5 5v38"/>',
  coins: '<circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="12.5" fill="none" stroke-width="1.8"/><path d="M24 17.500l2 4.3 4.6.5-3.4 3.2.9 4.6-4.1-2.3-4.1 2.3.9-4.6-3.4-3.2 4.6-.5z" stroke-width="1.8"/>',
  bullion: '<path d="M15 13h18l8 11H7z"/><path d="M7 24h34l-4 13H11z"/>',
  scrap: '<circle cx="16" cy="30" r="9.5"/><circle cx="16" cy="30" r="4" fill="none" stroke-width="1.8"/><path d="M27 8l11 3-2 10-9-3z"/><path d="M33 29l8 3-4 9-7-4z"/>',
  industrial: '<circle cx="15" cy="32" r="7.5"/><circle cx="33" cy="32" r="7.5"/><circle cx="24" cy="16" r="7.5"/>',
  solder: '<circle cx="21" cy="22" r="15"/><circle cx="21" cy="22" r="5" fill="none"/><path d="M33 31c8 1 10 8 2 12" fill="none"/>',
  lab: '<path d="M20 6v13L9 38a3 3 0 0 0 2.6 4.500h24.800A3 3 0 0 0 39 38L28 19V6z"/><path d="M17 6h14M14.5 30h19" fill="none"/>',
  dental: '<path d="M16 6c-6 0-9.5 5-8.5 11 .8 5 2 8 3 13 .8 4 1 12 4.5 12 4 0 2.5-12 9-12s5 12 9 12c3.5 0 3.7-8 4.5-12 1-5 2.2-8 3-13 1-6-2.5-11-8.5-11-4 0-5 2-8 2s-4-2-8-2z"/>',
  batteries: '<path d="M8 18v12c0 3.9 7.2 7 16 7s16-3.1 16-7V18"/><ellipse cx="24" cy="18" rx="16" ry="7"/><path d="M24 15v6M21 18h6" fill="none" stroke-width="2"/>',
  xray: '<rect x="9" y="5" width="30" height="38" rx="3"/><path d="M24 12v24M16 18c4-2 12-2 16 0M15 25c5-2 13-2 18 0M16 32c4-2 12-2 16 0" fill="none" stroke-width="2"/>',
  more: '<rect x="7" y="7" width="14" height="14" rx="3"/><rect x="27" y="7" width="14" height="14" rx="3"/><rect x="7" y="27" width="14" height="14" rx="3"/><rect x="27" y="27" width="14" height="14" rx="3"/>',
  // coins, by what is stamped on them
  dime90: '<circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="14.5" fill="none" stroke-width="1.4"/><text x="24" y="28.7" text-anchor="middle" font-size="13" font-weight="800" fill="currentColor" stroke="none">10¢</text>',
  quarter90: '<circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="14.5" fill="none" stroke-width="1.4"/><text x="24" y="28.7" text-anchor="middle" font-size="13" font-weight="800" fill="currentColor" stroke="none">25¢</text>',
  half90: '<circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="14.5" fill="none" stroke-width="1.4"/><text x="24" y="28.7" text-anchor="middle" font-size="13" font-weight="800" fill="currentColor" stroke="none">50¢</text>',
  half40: '<circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="14.5" fill="none" stroke-width="1.4"/><text x="24" y="28.7" text-anchor="middle" font-size="13" font-weight="800" fill="currentColor" stroke="none">50¢</text>',
  dollar90: '<circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="14.5" fill="none" stroke-width="1.4"/><text x="24" y="29.4" text-anchor="middle" font-size="15" font-weight="800" fill="currentColor" stroke="none">$1</text>',
  nickel35: '<circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="14.5" fill="none" stroke-width="1.4"/><text x="24" y="29.4" text-anchor="middle" font-size="15" font-weight="800" fill="currentColor" stroke="none">5¢</text>',
  eagle: '<circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="14.5" fill="none" stroke-width="1.4"/><text x="24" y="28.0" text-anchor="middle" font-size="11" font-weight="800" fill="currentColor" stroke="none">1 oz</text>',
  // how they were paid
  cash: '<rect x="4" y="12" width="40" height="24" rx="3"/><circle cx="24" cy="24" r="6"/><path d="M10 18v0M38 30v0" fill="none"/>',
  check: '<rect x="4" y="11" width="40" height="26" rx="3"/><path d="M10 19h14M10 29c3-4 5 3 8-1s4 2 7 0M32 19h6" fill="none" stroke-width="2"/>',
  other: '<circle cx="10" cy="24" r="4"/><circle cx="24" cy="24" r="4"/><circle cx="38" cy="24" r="4"/>',
  // small marks
  scale: '<path d="M8 41h32M24 41V10M10 13h28" fill="none"/><path d="M10 13L4.5 27a6 6 0 0 0 11 0zM38 13l-5.5 14a6 6 0 0 0 11 0z"/>',
  dollar: '<path d="M32 16c-3-3-14-4-14 4 0 9 14 5 14 13 0 8-12 7-15 3M24 8v32" fill="none"/>',
  moon: '<path d="M33 5a20 20 0 1 0 10 31A17 17 0 0 1 33 5z" fill="currentColor"/>',
  sound: '<path d="M8 19h8l10-8v26l-10-8H8z"/><path d="M32 18a9 9 0 0 1 0 12M36.500 13a16 16 0 0 1 0 22" fill="none"/>',
  help: '<circle cx="24" cy="24" r="19" fill="none"/><path d="M18 19a6 6 0 1 1 9 5.200c-2 1.2-3 2.3-3 4.800M24 35.500v0" fill="none"/>',
  menu: '<path d="M7 13h34M7 24h34M7 35h34" fill="none"/>',
  eye: '<path d="M4 24s7-12.5 20-12.500S44 24 44 24s-7 12.5-20 12.500S4 24 4 24z" fill="none"/><circle cx="24" cy="24" r="5.5" fill="none"/>',
  print: '<path d="M14 18V6h20v12M14 34H8V20h32v14h-6M14 28h20v14H14z" fill="none"/>',
  person: '<circle cx="24" cy="15" r="8" fill="none"/><path d="M8 42c1-9 7.5-14 16-14s15 5 16 14" fill="none"/>',
  people: '<circle cx="17" cy="16" r="7" fill="none"/><path d="M4 41c1-8 6-12.5 13-12.500S29 33 30 41" fill="none"/><circle cx="33" cy="18" r="5.5" fill="none"/><path d="M34 29c5.5.5 9 4 10 10" fill="none"/>',
  receipt: '<path d="M11 5h26v38l-4.5-3-4.3 3-4.2-3-4.2 3-4.3-3L11 43z" fill="none"/><path d="M17 15h14M17 23h14M17 31h8" fill="none"/>',
  paper: '<path d="M12 5h17l8 8v30H12z" fill="none"/><path d="M29 5v8h8" fill="none"/>',
  out: '<path d="M20 7H9v34h11M19 24h22M33 15l9 9-9 9" fill="none"/>',
  pdf: '<path d="M24 6v24M14 21l10 10 10-10M8 40h32" fill="none"/>',
  next: '<path d="M7 24h32M28 12l12 12-12 12" fill="none"/>',
  back: '<path d="M41 24H9M20 12L8 24l12 12" fill="none"/>',
  home: '<path d="M6 23L24 7l18 16" fill="none"/><path d="M11 20v20h26V20" fill="none"/><path d="M20 40V29h8v11" fill="none"/>',
  bell: '<path d="M12 34V22a12 12 0 0 1 24 0v12l4 4H8z" fill="none"/><path d="M20 42a4 4 0 0 0 8 0" fill="none"/>',
  stop: '<circle cx="24" cy="24" r="19" fill="none"/><path d="M24 13v14M24 34v.5" fill="none"/>',
  grid: '<rect x="7" y="7" width="14" height="14" rx="3" fill="none"/><rect x="27" y="7" width="14" height="14" rx="3" fill="none"/><rect x="7" y="27" width="14" height="14" rx="3" fill="none"/><rect x="27" y="27" width="14" height="14" rx="3" fill="none"/>',
  minus: '<path d="M8 24h32" fill="none"/>',
  plus: '<path d="M24 8v32M8 24h32" fill="none"/>',
  tick: '<path d="M8 25l11 11 21-23" fill="none"/>',
  down: '<path d="M10 17l14 14 14-14" fill="none"/>',
  go: '<path d="M17 10l14 14-14 14" fill="none"/>',
  refresh: '<path d="M40 24a16 16 0 1 1-5-11.600M40 7v10H30" fill="none"/>',
  text: '<path d="M6 9h36v24H22l-10 8v-8H6z" fill="none"/>',
  mail: '<rect x="5" y="10" width="38" height="28" rx="3" fill="none"/><path d="M6 13l18 14 18-14" fill="none"/>'
};
export const icon = (name, cls = "ic") => `<svg class="${cls}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">${P[name] || P.more}</svg>`;
export function hydrateIcons(root = document) { root.querySelectorAll("[data-ic]").forEach(el => { el.outerHTML = icon(el.dataset.ic, el.dataset.icClass || "ic"); }); }
