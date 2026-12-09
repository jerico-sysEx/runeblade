// SVG icon paths (24x24 viewBox), ported from concepts/ui.js.
export const P = {
  forge: '<path d="M12 2l3 7 7 1-5 5 2 7-7-4-7 4 2-7-5-5 7-1z" fill="currentColor"/>',
  frenzy: '<path d="M12 2c1 5 6 7 6 13a6 6 0 0 1-12 0c0-3 2-4 3-7 1 1 2 2 3 1 0-2 0-4 0-7z" fill="currentColor"/>',
  rupture: '<path d="M13 2L4 14h6l-1 8 9-12h-6z" fill="currentColor"/>',
  blink: '<path d="M4 5l7 7-7 7M12 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  attack: '<path d="M12 2l2 12h-4zM7 14h10M12 14v8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  keen: '<path d="M12 2l8 10-8 10-8-10z" fill="currentColor"/>',
  rush: '<path d="M5 18l7-7 7 7M5 11l7-7 7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  harvest: '<path d="M12 2l8 5v10l-8 5-8-5V7z" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>',
  crimson: '<path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2 4.5 4.5 0 0 1 8 2c0 6-8 11-8 11z" fill="currentColor"/>',
  node: '<path d="M12 3l7 9-7 9-7-9z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>',
  skull: '<path d="M12 3a7 7 0 0 0-7 7c0 2 1 3.5 2 4.5V18h10v-3.5c1-1 2-2.5 2-4.5a7 7 0 0 0-7-7z" fill="currentColor"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  shield: '<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" fill="currentColor"/>',
  wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 13h16a3 3 0 1 1-3 3M3 18h8" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
};
export const SKULL_D = 'M12 3a7 7 0 0 0-7 7c0 2 1 3.5 2 4.5V18h10v-3.5c1-1 2-2.5 2-4.5a7 7 0 0 0-7-7z';
export const TENT_D = 'M12 3L2 20h20zM12 11l-3.5 9h7z';
export const ico = (n, s = 24) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24">${P[n] || ''}</svg>`;
