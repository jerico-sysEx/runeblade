// Rune Echo and awakening rules (Batch C1). Pure functions (no DOM, no three.js) so node can test them.
// All numbers come from config.js: ECHO_RULES, ECHO_ROLES, ECHO_SOURCES, AWAKENING.
import { ECHO_RULES as ER, ECHO_ROLES, ECHO_SOURCES, AWAKENING, MONSTERS, SKILL_POOL, SKILL_STAGE, LOADOUT_SIZE, DEFAULT_LOADOUT, SKILLS, PASSIVES } from '../config.js';

// Awakening stage 0..4. Sequential: stage i needs every earlier stage.
// Stage i needs the hero level, and its boss kill (bossKills = [type]) or, for the last stage, the trial.
export function stageOf({ level = 1, bossKills = [], trialDone = false } = {}) {
  let st = 0;
  for (let i = 1; i < AWAKENING.length; i++) {
    const a = AWAKENING[i];
    if (level < a.level || (a.boss && !bossKills.includes(a.boss)) || (a.trial && !trialDone)) break;
    st = i;
  }
  return st;
}
export const stageInfo = i => AWAKENING[Math.min(AWAKENING.length - 1, Math.max(0, Math.floor(i) || 0))];

// ---- skill loadout (Batch C2: 5 skills, 4 slots). One rule for the HUD, manual casts and AUTO.
// A skill is open from its SKILL_STAGE (Echo Call 1, Rune Mend 2; the others from the start).
export const skillOpen = (skill, stage) => SKILL_POOL.includes(skill) && stage >= (SKILL_STAGE[skill] ?? 0);
// Skills on the buttons: the loadout's open skills, at most the stage's slot count (3 before Rune Awakening, then 4).
export const shownSkills = (loadout, stage) => loadout.filter(s => skillOpen(s, stage)).slice(0, stageInfo(stage).slots);
// A valid loadout: LOADOUT_SIZE different SKILL_POOL ids, and every skill in it is open at this stage. Else null.
export function validLoadout(ids, stage) {
  if (!Array.isArray(ids) || ids.length !== LOADOUT_SIZE || new Set(ids).size !== ids.length) return null;
  if (!ids.every(k => SKILL_POOL.includes(k) && (DEFAULT_LOADOUT.includes(k) || skillOpen(k, stage)))) return null; // the C1 skills are always allowed (Echo Call waits hidden)
  return [...ids];
}

// Role key ('melee'|'ranged'|'tank'|'healer'|'boss') of a monster type, or null for an unknown type.
export const echoRole = type => (Object.hasOwn(ECHO_SOURCES, type) ? ECHO_SOURCES[type] : null);
export const echoName = type => `${MONSTERS[type]?.name ?? type} Echo`;
// +levelPower per level above 1 (level 10 = x1.315 with 0.035).
export const levelMult = level => 1 + ER.levelPower * (Math.min(ER.maxLevel, Math.max(1, level)) - 1);

// Stats of one echo from the hero's derived stats (stats.derive: atk, matk, aps, critChance, critDmg, maxHp) and the gear echoPower (percent points, 0 = none).
// dps = hero DPS (heroDps) x role dps share x levelMult x (1 + echoPower / 100): the echo's single-target DPS. Echo power applies once, here.
// atk = damage of one hit = dps x interval (boss: dps / (1 / interval + slam.mult / slam.every), so hits + slam give the same DPS; the slam deals atk x slam.mult). No crits.
// maxHp = hero maxHp x role hp x the same factor (whole number).
// Physical: normal-attack DPS (atk x aps x crit factor, no buffs), the C1 base.
export const physDps = s => s.atk * s.aps * (1 + Math.min(1, s.critChance / 100) * (s.critDmg / 100 - 1));
// Magical (C3-5): the Rune income of normal swings (crits + 1 per hitsPerRune swings with no crit, no misses) spent on Rune Rupture
// (MATK x crit damage x perRune per Rune; Magic power is already in MATK), plus its base hit at most once per cooldown (one cast per
// full Rune bar). No buffs, no burst.
export function magicDps(s) {
  const c = Math.min(1, s.critChance / 100), runes = s.aps * (c + (1 - c) / PASSIVES.runeHarvest.hitsPerRune);
  const casts = Math.min(1 / SKILLS.rupture.cd, runes / PASSIVES.runeHarvest.maxRunes);
  return (s.matk || 0) * s.critDmg / 100 * (SKILLS.rupture.perRune * runes + casts);
}
// C3-5: the echo base is the higher of the two, so a Mage's echoes are as strong as a Warrior's.
export const heroDps = s => Math.max(physDps(s), magicDps(s));
export function echoStats(echo, heroStats, echoPower = 0) {
  const role = echoRole(echo.type), r = ECHO_ROLES[role];
  const f = levelMult(echo.level) * (1 + (echoPower || 0) / 100), dps = heroDps(heroStats) * r.dps * f;
  const atk = r.slam ? dps / (1 / r.interval + r.slam.mult / r.slam.every) : dps * r.interval;
  return { role, dps, atk, interval: r.interval, range: r.range, maxHp: Math.max(1, Math.round(heroStats.maxHp * r.hp * f)),
    reduction: r.reduction ?? 0, heal: r.heal ?? null, taunt: r.taunt ?? null, slam: r.slam ?? null };
}

// Echo XP from level L to L+1; Infinity at the max level (a bar of xp / xpNeed stays 0).
export const xpNeed = level => (level >= ER.maxLevel ? Infinity : ER.xpToNext(level));
// Adds XP to an echo { level, xp } in place; returns the levels gained. At the max level xp stays 0.
export function addXp(echo, n) {
  let gained = 0;
  if (echo.level >= ER.maxLevel) { echo.xp = 0; return 0; }
  echo.xp += Math.max(0, n);
  while (echo.level < ER.maxLevel && echo.xp >= ER.xpToNext(echo.level)) { echo.xp -= ER.xpToNext(echo.level); echo.level++; gained++; }
  if (echo.level >= ER.maxLevel) echo.xp = 0;
  return gained;
}

// Extraction chance on a kill. monster: { boss: bool } (a game monster) or a type string.
export function extractChance(monster) {
  const boss = typeof monster === 'string' ? MONSTERS[monster]?.kind === 'boss' : !!(monster?.boss ?? MONSTERS[monster?.type]?.kind === 'boss');
  return boss ? ER.chanceBoss : ER.chanceNormal;
}
