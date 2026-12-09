// Level, XP, stat points, skill choices and the save in localStorage.
import { POINTS_PER_LEVEL, STAT_START, STAT_MAX, MAX_LEVEL, xpToNext, UPGRADES } from './config.js';
import { derive } from './stats.js';

const KEY = 'runeblade.save.v1';
const fresh = () => ({ level: 1, xp: 0, alloc: { str: STAT_START, agi: STAT_START, luk: STAT_START, dex: STAT_START, vit: STAT_START }, choices: {}, zoom: 0.5, pos: null, waystones: ['camp'] });

export function createProgress(game) {
  let s = fresh();
  try { const raw = localStorage.getItem(KEY); if (raw) s = { ...s, ...JSON.parse(raw) }; } catch { /* new save */ }

  const p = {
    get level() { return s.level; }, get xp() { return s.xp; }, get alloc() { return { ...s.alloc }; },
    get choices() { return { ...s.choices }; }, get zoom() { return s.zoom; },
    xpToNext: () => xpToNext(s.level),
    pointsTotal: () => (s.level - 1) * POINTS_PER_LEVEL,
    pointsSpent: () => Object.values(s.alloc).reduce((a, v) => a + (v - STAT_START), 0),
    pointsLeft: () => p.pointsTotal() - p.pointsSpent(),
    // Set a whole allocation at once (stats panel Confirm). Returns false if not valid.
    setAlloc(alloc) {
      const spent = Object.values(alloc).reduce((a, v) => a + (v - STAT_START), 0);
      if (spent > p.pointsTotal() || Object.values(alloc).some(v => v < STAT_START || v > STAT_MAX)) return false;
      s.alloc = { ...alloc }; changed(); return true;
    },
    resetStats() { for (const k of Object.keys(s.alloc)) s.alloc[k] = STAT_START; changed(); },
    // Skill fork: skill 'runeforge'|'frenzy'|'rupture'|'blink', tier 10|20|30, option 0|1
    choose(skill, tier, option) { if (s.level < tier) return false; s.choices[`${skill}.${tier}`] = option; changed(); return true; },
    // Set of chosen upgrade ids, e.g. 'twinEcho'
    upgrades() {
      const set = new Set();
      for (const [key, opt] of Object.entries(s.choices)) { const [sk, tier] = key.split('.'); const u = UPGRADES[sk]?.[tier]?.[opt]; if (u) set.add(u.id); }
      return set;
    },
    addXp(n) {
      if (s.level >= MAX_LEVEL) return;
      s.xp += n;
      let up = 0;
      while (s.level < MAX_LEVEL && s.xp >= xpToNext(s.level)) { s.xp -= xpToNext(s.level); s.level++; up++; }
      if (up) { changed(); game.emit('levelup', { level: s.level }); } else save();
    },
    setZoom(t) { s.zoom = t; save(); },
    // Last hero position {x, z} (saved every few seconds and on pause); null = start at the camp.
    get pos() { return s.pos ? { ...s.pos } : null; },
    savePos(x, z) { s.pos = { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 }; save(); },
    // Waystones: ids unlocked by touching them ('camp' is always unlocked).
    waystones: () => [...s.waystones],
    unlockWaystone(id) { if (s.waystones.includes(id)) return false; s.waystones.push(id); save(); game.emit('waystoneUnlocked', { id }); return true; },
    save,
    wipe() { s = fresh(); changed(); },
  };
  function save() { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or blocked */ } }
  function changed() { game.stats = derive(s.alloc, s.level, game.combat?.statMods?.() || {}); save(); game.emit('progress', p); }
  game.stats = derive(s.alloc, s.level);
  return p;
}
