// Graphics, sound and loot settings (plain helper, not a feature module). game.settings also holds ui.js' autoSkills and dmgNumbers.
const KEY = 'runeblade.settings';
const DEF = { quality: 'auto', fpsCap: 60, volume: 0.8, autoSalvage: false, helmetVisible: true }; // autoSalvage: Common + Uncommon to Rune Shards on pickup (loot.js); helmetVisible: draw the helmet visual (hero.js, no UI yet)
const OK = { quality: v => ['auto', 'low', 'medium', 'high'].includes(v), fpsCap: v => v === 30 || v === 60, volume: v => typeof v === 'number' && v >= 0 && v <= 1, autoSalvage: v => typeof v === 'boolean', helmetVisible: v => typeof v === 'boolean' };

export function initSettings(game) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* blocked or bad JSON */ }
  const s = game.settings = Object.assign(game.settings || {}, DEF);
  for (const k in DEF) if (OK[k](saved[k])) s[k] = saved[k];
  game.setSetting = (k, v) => {
    if (!OK[k]?.(v) || s[k] === v) return;
    s[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.keys(DEF).map(k => [k, s[k]])))); } catch { /* blocked */ }
    game.emit('settings', s);
  };
}
