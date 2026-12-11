// Rune Echo and awakening rules (Batch C1). Pure functions (no DOM, no three.js) so node can test them.
// All numbers come from config.js: ECHO_RULES, ECHO_ROLES, ECHO_SOURCES, AWAKENING.
import { ECHO_RULES as ER, ECHO_ROLES, ECHO_SOURCES, AWAKENING, MONSTERS, SKILL_POOL, SKILL_PAGE2_LEVEL, SKILL_FILL_ORDER, LOADOUT_SIZE, DEFAULT_LOADOUT, SKILLS, PASSIVES } from '../config.js';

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

// ---- skill loadout and pages (Batch C2: 5 skills, 4 slots; skill pages 2026-12-12: 2 pages of 4). One rule for the HUD, manual casts and AUTO.
// A skill is open from its registry unlock (SKILLS[id].unlock: stage = awakening stage, level = hero level; Echo Call 1, Rune Mend 2, the others from the start).
// `level` omitted = the level gate is not checked (old callers); every game caller passes it.
export const skillOpen = (skill, stage, level) => {
  const u = SKILLS[skill]?.unlock;
  return SKILL_POOL.includes(skill) && stage >= (u?.stage ?? 0) && (level === undefined || level >= (u?.level ?? 0));
};
// Skills on the page-1 buttons: the loadout's open skills, at most the stage's slot count (3 before Rune Awakening, then 4).
export const shownSkills = (loadout, stage, level) => loadout.filter(s => skillOpen(s, stage, level)).slice(0, stageInfo(stage).slots);
// A valid loadout (page 1): LOADOUT_SIZE different SKILL_POOL ids, and every skill in it is open at this stage. Else null.
export function validLoadout(ids, stage, level) {
  if (!Array.isArray(ids) || ids.length !== LOADOUT_SIZE || new Set(ids).size !== ids.length) return null;
  if (!ids.every(k => SKILL_POOL.includes(k) && (DEFAULT_LOADOUT.includes(k) || skillOpen(k, stage, level)))) return null; // the C1 skills are always allowed (Echo Call waits hidden)
  return [...ids];
}
// Page 2 opens at hero level SKILL_PAGE2_LEVEL.
export const page2Open = level => level >= SKILL_PAGE2_LEVEL;
// Page 2 = LOADOUT_SIZE slots, each null (empty) or a pool skill id that is open and not on page 1. Always returns a clean array: a bad entry becomes null, a locked page is all null.
export function validLoadout2(ids, page1, stage, level) {
  const out = Array(LOADOUT_SIZE).fill(null);
  if (!page2Open(level) || !Array.isArray(ids)) return out;
  const seen = new Set(page1 || []);
  for (let i = 0; i < LOADOUT_SIZE; i++) {
    const k = ids[i];
    if (typeof k === 'string' && SKILL_POOL.includes(k) && !seen.has(k) && skillOpen(k, stage, level)) { out[i] = k; seen.add(k); }
  }
  return out;
}
// Page 2 auto-fill (build 1 step 4): open skills that were never offered (not in `seen`) and are on neither page go into the EMPTY page-2 slots, in SKILL_FILL_ORDER
// then registry order. Every open skill that was a candidate becomes seen, placed or not, so a skill the player removes later does not come back. A slot with a skill is
// never changed. Returns { page2, seen, added } (new arrays; page2 stays all null while the page is locked).
export function fillSkills2(page1, page2, seen, stage, level) {
  const out = Array(LOADOUT_SIZE).fill(null).map((_, i) => page2?.[i] ?? null), seenNew = [...(seen || [])];
  if (!page2Open(level)) return { page2: out.map(() => null), seen: seenNew, added: [] };
  const on = new Set([...(page1 || []), ...out.filter(Boolean)]), had = new Set(seenNew);
  const cand = SKILL_POOL.filter(k => !on.has(k) && !had.has(k) && skillOpen(k, stage, level));
  cand.sort((a, b) => { const ia = SKILL_FILL_ORDER.indexOf(a), ib = SKILL_FILL_ORDER.indexOf(b); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); }); // stable: ties keep registry order
  const added = [];
  for (const k of cand) { const i = out.indexOf(null); if (i < 0) break; out[i] = k; added.push(k); }
  for (const k of cand) seenNew.push(k);
  return { page2: out, seen: seenNew, added };
}
// Skills on the page-2 buttons (empty slots left out).
export const shownSkills2 = (ids, stage, level) => (page2Open(level) ? (ids || []).filter(k => k && skillOpen(k, stage, level)) : []);
// Both pages: { 1: ids, 2: ids, equipped: all ids on both pages (cooldowns run for all; AUTO and canUse use this list), open2 }.
export function skillPages(page1, page2, stage, level) {
  const p1 = shownSkills(page1, stage, level), p2 = shownSkills2(page2, stage, level);
  return { 1: p1, 2: p2, equipped: [...p1, ...p2], open2: page2Open(level) };
}
// What the HUD shows. page = the wanted page (1|2, not saved). Page 2 shows only when it holds a skill; the swap button needs the same.
export function pageView(page, pages) {
  const want = page === 2 && pages[2].length ? 2 : 1;
  return { page: want, shown: pages[want], hidden: pages[want === 1 ? 2 : 1], canSwap: pages[2].length > 0 };
}
// The page after a swap (Tab or the swap button).
export const swapPage = (page, pages) => pageView(page === 1 ? 2 : 1, pages).page;

// Role key ('melee'|'ranged'|'tank'|'healer'|'boss') of a monster type, or null for an unknown type.
// Echo slot auto-fill: keeps the active list as it is (order and picks of the player), then adds roster echoes that are not active, highest level first
// (ties: roster order), until `room` (stageInfo(stage).echoes). Returns the new active list. Never removes or reorders an entry.
export function fillSlots(echoes, active, room) {
  const out = [...active], have = new Set(out);
  const rest = echoes.map((e, i) => ({ e, i })).filter(({ e }) => !have.has(e.type)).sort((a, b) => (b.e.level - a.e.level) || (a.i - b.i));
  for (const { e } of rest) { if (out.length >= room) break; out.push(e.type); }
  return out;
}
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
