// Stat formulas. Pure functions (no DOM, no three.js) so node can test them.
import { HERO, PASSIVES, SKILLS, STAT_START, STAT_KEYS, STAT_RULES as SR, UPGRADE_VALUES as UV } from './config.js';

// alloc: { str, agi, int, dex, luk, vit } (each starts at STAT_START). level: hero level. stage: awakening stage (Keen Edge from PASSIVES.keenEdge.stage).
// mods (optional): combat buffs { atkPct, aps, critChance, critDmg } plus gear (items.gearMods). Merge both with mergeMods.
//   atkPct and aps are fractions (0.1 = +10 %); every other percent stat is in percent points.
//   Gear: atkFlat, matkFlat, magic (Magic power %, x MATK), maxHp, hpPct, dmgReduction, moveSpeed, lifesteal, healPower, echoPower,
//   hit, flee, cdr, and attribute points str / agi / int / dex / luk / vit (added to the allocation).
// C3: Magic power is applied ONCE, here (matk). Skills that use matk must not multiply by magic again.
export function derive(alloc, level, mods = {}, stage = 0) {
  const a = {};
  for (const k of STAT_KEYS) a[k] = (alloc?.[k] ?? STAT_START) + Math.round(mods[k] || 0);
  const keen = stage >= PASSIVES.keenEdge.stage ? PASSIVES.keenEdge : { critChance: 0, critDmg: 0 };
  const atk = Math.round((HERO.baseAtk + SR.strAtk * a.str + (mods.atkFlat || 0)) * (1 + (mods.atkPct || 0)));
  const matk = Math.round((HERO.baseMatk + SR.intMatk * a.int + (mods.matkFlat || 0)) * (1 + (mods.magic || 0) / 100));
  const aps = Math.min(HERO.apsCap, HERO.baseAps * (1 + SR.agiAps * a.agi + (mods.aps || 0)));
  const critChance = Math.min(HERO.critCap, HERO.baseCrit + keen.critChance + SR.lukCrit * a.luk + (mods.critChance || 0));
  const critDmg = HERO.baseCritDmg + keen.critDmg + SR.dexCritDmg * a.dex + (mods.critDmg || 0);
  const maxHp = Math.round((HERO.baseHp + HERO.hpPerLevel * level + SR.vitHp * a.vit + (mods.maxHp || 0)) * (1 + (mods.hpPct || 0) / 100));
  const dmgReduction = Math.min(SR.reductionCap, SR.vitReduction * a.vit + (mods.dmgReduction || 0)); // percent, capped
  return { atk, matk, aps, critChance, critDmg, maxHp, dmgReduction,
    hit: SR.dexHit * a.dex + (mods.hit || 0), flee: HERO.baseFlee + SR.agiFlee * a.agi + (mods.flee || 0),
    physSkill: SR.strSkill * a.str, cdr: Math.min(SR.cdrCap, mods.cdr || 0),
    moveSpeed: mods.moveSpeed || 0, magic: mods.magic || 0, lifesteal: mods.lifesteal || 0,
    healPower: SR.intHeal * a.int + (mods.healPower || 0), echoPower: mods.echoPower || 0, attrs: a };
}

// Sum of two mod objects (combat buffs + gear).
export function mergeMods(a = {}, b = {}) {
  const o = { ...a };
  for (const k in b) o[k] = (o[k] || 0) + b[k];
  return o;
}

// One hit. rng: () => [0,1). Returns { dmg, crit }. magic: the hit uses MATK (Magic power is already in it), else ATK.
export function rollHit(stats, rng = Math.random, { mult = 1, forceCrit = false, extraCritChance = 0, magic = false } = {}) {
  const crit = forceCrit || rng() * 100 < Math.min(100, stats.critChance + extraCritChance);
  const spread = 0.92 + rng() * 0.16; // +-8%
  const dmg = Math.max(1, Math.round((magic ? stats.matk : stats.atk) * mult * spread * (crit ? stats.critDmg / 100 : 1)));
  return { dmg, crit };
}

export function damageTaken(raw, stats) { return Math.max(1, Math.round(raw * (1 - stats.dmgReduction / 100))); }

export const runeforgeEcho = (upgrades) => (upgrades.has('twinEcho') ? UV.twinEchoPct : SKILLS.runeforge.echoPct);
