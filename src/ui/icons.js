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
  // equipment slots (Batch B) + bag, lock, Rune Shard
  weapon: '<path d="M20 4L9 15M15 4h5v5M6 14l4 4M4 20l3.5-3.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  helmet: '<path d="M4 15a8 8 0 0 1 16 0v5h-6v-5h-4v5H4z" fill="currentColor"/>',
  chest: '<path d="M8 3l4 3 4-3 5 4-3 4v10H6V11L3 7z" fill="currentColor"/>',
  gloves: '<path d="M7 21v-7L4.5 10a1.5 1.5 0 0 1 2.5-1.6L9 11V5a1.5 1.5 0 0 1 3 0v5V3.5a1.5 1.5 0 0 1 3 0V10V5.5a1.5 1.5 0 0 1 3 0V16l-2 5z" fill="currentColor"/>',
  boots: '<path d="M7 3h6v10l6 3a2 2 0 0 1 2 2v3H5V14z" fill="currentColor"/>',
  necklace: '<path d="M5 3c0 7 3 10 7 10s7-3 7-10" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 12l4 5-4 5-4-5z" fill="currentColor"/>',
  ring: '<circle cx="12" cy="14.5" r="6" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 2l3 4-3 2.5L9 6z" fill="currentColor"/>',
  charm: '<path d="M12 2l3 6 6 1-4.5 4.5L18 20l-6-3-6 3 1.5-6.5L3 9l6-1z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>',
  bag: '<path d="M8 7V6a4 4 0 0 1 8 0v1h3l1 14H4L5 7z" fill="currentColor"/>',
  lock: '<path d="M7 11V8a5 5 0 0 1 10 0v3" fill="none" stroke="currentColor" stroke-width="2.6"/><rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/>',
  shard: '<path d="M12 2l6 8-6 12-6-12z" fill="currentColor"/>',
  // Rune Echoes (Batch C1): Echo Call = a core with echo waves; echoes panel = a diamond and its echo
  runeMend: '<path d="M12 21s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 8a4.3 4.3 0 0 1 7.5 2.8C19.5 16.4 12 21 12 21z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12 10.5v6.5M9 13.6h6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  hunger: '<path d="M5 4l3 7-3 9M19 4l-3 7 3 9M12 3v18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  echoCall: '<circle cx="12" cy="12" r="3.4" fill="currentColor"/><path d="M7.2 7.2a6.8 6.8 0 0 0 0 9.6M16.8 7.2a6.8 6.8 0 0 1 0 9.6M4.2 4.2a11 11 0 0 0 0 15.6M19.8 4.2a11 11 0 0 1 0 15.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>',
  echoes: '<path d="M8 4l5 7.5L8 20l-5-8.5z" fill="currentColor"/><path d="M15 4l6 7.5L15 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" opacity=".85"/>',
};
export const SKULL_D = 'M12 3a7 7 0 0 0-7 7c0 2 1 3.5 2 4.5V18h10v-3.5c1-1 2-2.5 2-4.5a7 7 0 0 0-7-7z';
export const TENT_D = 'M12 3L2 20h20zM12 11l-3.5 9h7z';
export const ico = (n, s = 24) => `<svg class="ico" width="${s}" height="${s}" viewBox="0 0 24 24">${P[n] || ''}</svg>`;
