// Stat formulas. Pure functions (no DOM, no three.js) so node can test them.
import { HERO, PASSIVES, SKILLS, STAT_START, STAT_RULES as SR, UPGRADE_VALUES as UV } from './config.js';

// alloc: { str, agi, luk, dex, vit } (each starts at STAT_START). level: hero level.
// mods (optional): combat buffs { atkPct, aps, critChance, critDmg } plus gear (items.gearMods)
//   { atkFlat, maxHp, dmgReduction, moveSpeed, magic, lifesteal, healPower }. Merge both with mergeMods.
// moveSpeed, magic (Rune skill damage), lifesteal and healPower are percent bonuses (0 without gear).
export function derive(alloc, level, mods = {}) {
  const a = { str: STAT_START, agi: STAT_START, luk: STAT_START, dex: STAT_START, vit: STAT_START, ...alloc };
  const atkBase = HERO.baseAtk + SR.strAtk * a.str + (mods.atkFlat || 0);
  const atk = Math.round(atkBase * (1 + (mods.atkPct || 0)));
  const aps = Math.min(HERO.apsCap, HERO.baseAps * (1 + SR.agiAps * a.agi + (mods.aps || 0)));
  const critChance = Math.min(HERO.critCap, HERO.baseCrit + PASSIVES.keenEdge.critChance + SR.lukCrit * a.luk + (mods.critChance || 0));
  const critDmg = HERO.baseCritDmg + PASSIVES.keenEdge.critDmg + SR.dexCritDmg * a.dex + (mods.critDmg || 0);
  const maxHp = HERO.baseHp + HERO.hpPerLevel * level + SR.vitHp * a.vit + (mods.maxHp || 0);
  const dmgReduction = Math.min(SR.reductionCap, SR.vitReduction * a.vit + (mods.dmgReduction || 0)); // percent, capped
  return { atk, aps, critChance, critDmg, maxHp, dmgReduction,
    moveSpeed: mods.moveSpeed || 0, magic: mods.magic || 0, lifesteal: mods.lifesteal || 0, healPower: mods.healPower || 0 };
}

// Sum of two mod objects (combat buffs + gear).
export function mergeMods(a = {}, b = {}) {
  const o = { ...a };
  for (const k in b) o[k] = (o[k] || 0) + b[k];
  return o;
}

// One hit. rng: () => [0,1). Returns { dmg, crit }.
export function rollHit(stats, rng = Math.random, { mult = 1, forceCrit = false, extraCritChance = 0 } = {}) {
  const crit = forceCrit || rng() * 100 < Math.min(100, stats.critChance + extraCritChance);
  const spread = 0.92 + rng() * 0.16; // +-8%
  const dmg = Math.max(1, Math.round(stats.atk * mult * spread * (crit ? stats.critDmg / 100 : 1)));
  return { dmg, crit };
}

export function damageTaken(raw, stats) { return Math.max(1, Math.round(raw * (1 - stats.dmgReduction / 100))); }

export const runeforgeEcho = (upgrades) => (upgrades.has('twinEcho') ? UV.twinEchoPct : SKILLS.runeforge.echoPct);
