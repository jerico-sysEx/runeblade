// Stat formulas. Pure functions (no DOM, no three.js) so node can test them.
import { HERO, PASSIVES, SKILLS, STAT_START } from './config.js';

// alloc: { str, agi, luk, dex, vit } (each starts at STAT_START). level: hero level.
// mods (optional, from combat buffs): { atkPct, aps, critChance, critDmg, extraCritDmgFrenzy }
export function derive(alloc, level, mods = {}) {
  const a = { str: STAT_START, agi: STAT_START, luk: STAT_START, dex: STAT_START, vit: STAT_START, ...alloc };
  const atkBase = HERO.baseAtk + 2 * a.str;
  const atk = Math.round(atkBase * (1 + (mods.atkPct || 0)));
  const aps = Math.min(HERO.apsCap, HERO.baseAps * (1 + 0.01 * a.agi + (mods.aps || 0)));
  const critChance = Math.min(HERO.critCap, HERO.baseCrit + PASSIVES.keenEdge.critChance + 0.5 * a.luk + (mods.critChance || 0));
  const critDmg = HERO.baseCritDmg + PASSIVES.keenEdge.critDmg + 2 * a.dex + (mods.critDmg || 0);
  const maxHp = HERO.baseHp + HERO.hpPerLevel * level + 12 * a.vit;
  const dmgReduction = Math.min(60, 0.2 * a.vit); // percent, capped
  return { atk, aps, critChance, critDmg, maxHp, dmgReduction };
}

// One hit. rng: () => [0,1). Returns { dmg, crit }.
export function rollHit(stats, rng = Math.random, { mult = 1, forceCrit = false, extraCritChance = 0 } = {}) {
  const crit = forceCrit || rng() * 100 < Math.min(100, stats.critChance + extraCritChance);
  const spread = 0.92 + rng() * 0.16; // +-8%
  const dmg = Math.max(1, Math.round(stats.atk * mult * spread * (crit ? stats.critDmg / 100 : 1)));
  return { dmg, crit };
}

export function damageTaken(raw, stats) { return Math.max(1, Math.round(raw * (1 - stats.dmgReduction / 100))); }

export const runeforgeEcho = (upgrades) => (upgrades.has('twinEcho') ? 0.75 : SKILLS.runeforge.echoPct);
