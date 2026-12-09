// Pure combat rules (no DOM, no three.js) so node can test them. combat.js uses these for all the numbers.
// `ups` is the Set of chosen upgrade ids (game.progress.upgrades()).
import { PASSIVES, SKILLS, UPGRADE_VALUES as UV, COMBAT_RULES, UNIQUE_PASSIVES as UP, SKILL_STAGE, HIT_RULES as HR, MONSTERS } from '../config.js';
import { damageTaken, runeforgeEcho } from '../stats.js';

export const SKILL_IDS = ['runeforge', 'frenzy', 'rupture', 'blink', 'echoCall', 'runeMend'];
export const MAX_RUNES = PASSIVES.runeHarvest.maxRunes;
export const SWING_HIT_AT = 0.4; // the hit lands at 40% of the swing

export function makeState() {
  return {
    runes: 0,
    cooldowns: { runeforge: 0, frenzy: 0, rupture: 0, blink: 0, echoCall: 0, runeMend: 0 },
    cooldownMax: { runeforge: SKILLS.runeforge.cd, frenzy: SKILLS.frenzy.cd, rupture: SKILLS.rupture.cd, blink: SKILLS.blink.cd, echoCall: SKILLS.echoCall.cd, runeMend: SKILLS.runeMend.cd },
    buffs: { runeforge: 0, frenzy: 0, shield: 0, tailwind: 0, mend: 0 }, // mend = Rune Mend heal time left
    shieldTime: 0,
    bloodrush: { stacks: 0, timeLeft: 0 },
    blinkCharges: 1,
    nextCrit: false,     // Blink Step: the next hit always crits
    thriftReady: false,  // Rune Thrift: first hit after Runeforge gives 1 Rune
    echoSigilLeft: 0,    // Echo Sigil: crits that still give an extra Rune
    forgeHits: 0,        // Phantom Blade hit counter
    passives: new Set(), // Batch C2: unique passive ids of the equipped uniques (combat.js keeps it current)
    hunger: { stacks: 0, timeLeft: 0 }, // Grave Hunger
    mossCd: 0,           // Mossguard: seconds until it can trigger again
    hitRunes: 0,         // C3-2: landed swings with no crit since the last hit-Rune
    cdr: 0,              // C3: cooldown reduction % (game.stats.cdr; combat.js keeps it current and calls refreshLimits)
  };
}

// ---- numbers that upgrades change ----
// cdr = cooldown reduction in % (C3 gear stat): every skill except Blink and Echo Call.
export const cdMax = (skill, ups, cdr = 0) => {
  const base = SKILLS[skill].cd, f = 1 - Math.max(0, cdr || 0) / 100;
  if (skill === 'frenzy') return (base - (ups.has('swiftSigil') ? UV.swiftSigilSec : 0)) * f;
  if (skill === 'rupture') return (base - (ups.has('quickRupture') ? UV.quickRuptureSec : 0)) * f;
  if (skill === 'blink') return base - (ups.has('quickStep') ? UV.quickStepSec : 0);
  if (skill === 'echoCall') return base;
  return base * f;
};
export const duration = (skill, ups) => {
  if (skill === 'runeforge') return SKILLS.runeforge.duration + (ups.has('longForge') ? UV.longForgeSec : 0);
  if (skill === 'frenzy') return SKILLS.frenzy.duration + (ups.has('wideSigil') ? UV.wideSigilSec : 0);
  return 0;
};
export const blinkInvuln = (ups) => SKILLS.blink.invuln + (ups.has('longShadow') ? UV.longShadowSec : 0);
export const maxCharges = (ups) => (ups.has('twinStep') ? UV.twinStepCharges : 1);
export const frenzyCritDmg = (ups) => (ups.has('crimsonPeak') ? UV.crimsonPeakCritDmg : SKILLS.frenzy.critDmg);
export const ruptureMult = (runes, ups) => 1 + (ups.has('deepRunes') ? UV.deepRunesPerRune : SKILLS.rupture.perRune) * runes;
export const echoPct = (ups) => runeforgeEcho(ups);
export const FORGE_ATK = 1 + SKILLS.runeforge.atkBonus; // x1.4 on normal attacks while Runeforge runs
export const normalMult = (st) => (st.buffs.runeforge > 0 ? FORGE_ATK : 1);
export const BLINK_KILLING_MULT = UV.killingStepMult;

export function refreshLimits(st, ups) {
  for (const k of SKILL_IDS) { st.cooldownMax[k] = cdMax(k, ups, st.cdr); if (st.cooldowns[k] > st.cooldownMax[k]) st.cooldowns[k] = st.cooldownMax[k]; }
  st.blinkCharges = Math.min(st.blinkCharges, maxCharges(ups));
}

// ---- buffs that feed stats.derive ----
export function statMods(st, ups) {
  const f = st.buffs.frenzy > 0;
  return {
    // Runeforge's +40% is applied to normal attacks only (normalMult), not here, so Rupture is not boosted. Grave Hunger: +3% per stack (C2).
    atkPct: st.passives?.has('graveHunger') ? st.hunger.stacks * UP.graveHunger.atkPct / 100 : 0,
    aps: st.bloodrush.stacks * PASSIVES.bloodrush.apsPerStack + (f ? SKILLS.frenzy.aps : 0),
    critChance: f ? SKILLS.frenzy.critChance : 0,
    critDmg: f ? frenzyCritDmg(ups) : 0,
  };
}

// ---- skills ----
// echo = { stage, active, shown } (progress.stage(), number of active echoes, skills on the buttons). Echo Call and Rune Mend need
// their stage. With `shown` (combat.js always gives it), a loadout skill must be on a button: manual casts and AUTO follow the same rule.
export function canUse(st, skill, ups, echo) {
  if (skill === 'blink') return st.blinkCharges > 0;
  if (echo?.shown && !echo.shown.includes(skill)) return false;
  if (st.cooldowns[skill] > 0) return false;
  if (skill === 'runeforge') return st.runes >= SKILLS.runeforge.runes;
  if (skill === 'frenzy') return st.runes >= SKILLS.frenzy.runes;
  if (skill === 'rupture') return st.runes >= SKILLS.rupture.runesMin;
  if (skill === 'echoCall') return !!echo && echo.stage >= SKILL_STAGE.echoCall && echo.active >= 1;
  if (skill === 'runeMend') return !!echo && echo.stage >= SKILL_STAGE.runeMend && st.runes >= SKILLS.runeMend.runes;
  return false;
}

// Auto-skills (game.settings.autoSkills). near = { any: live monster within 5 m, boss: boss near, hpPct: hero HP in % }. Never Blink or Echo Call.
// echo = the same context as manual casts (canUse). Rune Mend first, only below autoHpPct and only when it can be cast (no Runes are held back for it).
export function autoSkill(st, ups, near, echo) {
  if (!near?.any) return null;
  if (near.hpPct < SKILLS.runeMend.autoHpPct && st.buffs.mend <= 0 && canUse(st, 'runeMend', ups, echo)) return 'runeMend';
  if (canUse(st, 'frenzy', ups, echo)) return 'frenzy';
  const frenzyOut = !!echo?.shown && !echo.shown.includes('frenzy'); // C2: Frenzy not in the loadout -> Runeforge does not wait for it
  if (canUse(st, 'runeforge', ups, echo) && (st.cooldowns.frenzy > 0 || frenzyOut)) return 'runeforge';
  const bothOn = st.buffs.runeforge > 0 && st.buffs.frenzy > 0;
  if (canUse(st, 'rupture', ups, echo) && (st.runes >= MAX_RUNES || (near.boss && bothOn && st.runes >= 3))) return 'rupture';
  return null;
}

// A barrier (Ward Sigil, Rune Mend, Mossguard): the larger amount wins and keeps the longer time; barriers never add up.
export function giveBarrier(st, amount, sec) {
  if (!(amount > 0) || amount < st.buffs.shield) return 0; // a weaker barrier changes nothing
  st.buffs.shield = amount; st.shieldTime = Math.max(st.shieldTime, sec);
  return amount;
}

// Pay for a skill and set its buffs. Returns { ok, runesSpent, shield } (shield = amount given by Ward Sigil).
export function cast(st, skill, ups, maxHp, echo) {
  if (!canUse(st, skill, ups, echo)) return { ok: false, runesSpent: 0, shield: 0 };
  let runesSpent = 0, shield = 0;
  if (skill === 'runeforge') {
    runesSpent = SKILLS.runeforge.runes; st.runes -= runesSpent;
    st.buffs.runeforge = duration('runeforge', ups); st.thriftReady = ups.has('runeThrift'); st.forgeHits = 0;
    st.cooldowns.runeforge = cdMax('runeforge', ups, st.cdr);
  } else if (skill === 'frenzy') {
    runesSpent = SKILLS.frenzy.runes; st.runes -= runesSpent;
    st.buffs.frenzy = duration('frenzy', ups); st.echoSigilLeft = ups.has('echoSigil') ? UV.echoSigilCrits : 0;
    if (ups.has('wardSigil')) shield = giveBarrier(st, Math.round(maxHp * UV.wardPct), UV.wardSec);
    st.cooldowns.frenzy = cdMax('frenzy', ups, st.cdr);
  } else if (skill === 'rupture') {
    runesSpent = st.runes; st.runes = 0; // all Runes
    st.cooldowns.rupture = cdMax('rupture', ups, st.cdr);
  } else if (skill === 'blink') {
    st.blinkCharges--;
    if (st.cooldowns.blink <= 0) st.cooldowns.blink = cdMax('blink', ups);
    st.nextCrit = true;
    if (ups.has('tailwind')) st.buffs.tailwind = UV.tailwindSec;
  } else if (skill === 'echoCall') {
    st.cooldowns.echoCall = cdMax('echoCall', ups); // no Rune cost
  } else if (skill === 'runeMend') {
    const m = SKILLS.runeMend;
    runesSpent = m.runes; st.runes -= runesSpent;
    st.buffs.mend = m.duration; // the heal comes from mendStep while this runs
    shield = giveBarrier(st, Math.round(maxHp * m.barrierPct / 100), m.barrierSec);
    st.cooldowns.runeMend = cdMax('runeMend', ups, st.cdr);
  }
  return { ok: true, runesSpent, shield };
}

// Time passes. Returns true when stats mods changed (a buff or stack ended).
export function tick(st, dt, ups) {
  const stacks0 = st.bloodrush.stacks, frenzy0 = st.buffs.frenzy > 0;
  const hunger0 = st.hunger.stacks;
  for (const k of ['runeforge', 'frenzy', 'rupture', 'echoCall', 'runeMend']) st.cooldowns[k] = Math.max(0, st.cooldowns[k] - dt);
  st.mossCd = Math.max(0, st.mossCd - dt);
  if (st.hunger.stacks > 0 && (st.hunger.timeLeft -= dt) <= 0) { st.hunger.stacks = 0; st.hunger.timeLeft = 0; }
  if (st.blinkCharges < maxCharges(ups)) {
    st.cooldowns.blink = Math.max(0, st.cooldowns.blink - dt);
    if (st.cooldowns.blink <= 0) { st.blinkCharges++; if (st.blinkCharges < maxCharges(ups)) st.cooldowns.blink = cdMax('blink', ups); }
  } else st.cooldowns.blink = 0;
  for (const k of ['runeforge', 'frenzy', 'tailwind']) st.buffs[k] = Math.max(0, st.buffs[k] - dt);
  if (st.shieldTime > 0) { st.shieldTime -= dt; if (st.shieldTime <= 0) { st.shieldTime = 0; st.buffs.shield = 0; } }
  if (st.bloodrush.stacks > 0) {
    st.bloodrush.timeLeft -= dt;
    if (st.bloodrush.timeLeft <= 0) { st.bloodrush.stacks = 0; st.bloodrush.timeLeft = 0; }
  }
  return stacks0 !== st.bloodrush.stacks || frenzy0 !== (st.buffs.frenzy > 0) || hunger0 !== st.hunger.stacks;
}

// Rune Mend heal for this frame, in % of max HP (combat.js heals it through healHp, so heal power applies). Call once per frame.
export function mendStep(st, dt) {
  if (st.buffs.mend <= 0) return 0;
  const t = Math.min(dt, st.buffs.mend);
  st.buffs.mend = Math.max(0, st.buffs.mend - t);
  return SKILLS.runeMend.healPct / SKILLS.runeMend.duration * t;
}

// ---- unique passives (Batch C2); st.passives = ids of the equipped uniques ----
// Whispering Runes: % of max HP healed for Runes that were really spent (a Rupture with no target gives them back: 0).
export const runesHealPct = (st, runes) => (st.passives.has('whisperingRunes') && runes > 0 ? runes * UP.whisperingRunes.healPct : 0);
// Mossguard: after a hit that leaves the hero alive below hpPct. Returns the barrier given (0 = none).
export function mossguard(st, hp, maxHp) {
  const g = UP.mossguard;
  if (!st.passives.has('mossguard') || st.mossCd > 0 || hp <= 0 || hp >= maxHp * g.hpPct / 100) return 0;
  st.mossCd = g.cd;
  return giveBarrier(st, Math.round(maxHp * g.barrierPct / 100), g.sec);
}
// Grave Hunger: a kill by the hero. Returns true when the stats change.
export function hungerKill(st) {
  if (!st.passives.has('graveHunger')) return false;
  const g = UP.graveHunger, b = st.hunger.stacks;
  st.hunger.stacks = Math.min(g.max, b + 1); st.hunger.timeLeft = g.sec;
  return st.hunger.stacks !== b;
}
// The equipped uniques changed. Removing Gravebrand ends its stacks. Returns true when the stats change.
export function setPassives(st, ids) {
  const had = st.hunger.stacks;
  st.passives = new Set(ids);
  if (!st.passives.has('graveHunger')) { st.hunger.stacks = 0; st.hunger.timeLeft = 0; }
  return had !== st.hunger.stacks;
}

// Rune Rupture found no target at its delayed hit: give back the Runes and the forced crit, short cooldown.
export function refundRupture(st, runesSpent, hadNextCrit) {
  st.runes = Math.min(MAX_RUNES, st.runes + runesSpent);
  if (hadNextCrit) st.nextCrit = true;
  st.cooldowns.rupture = Math.min(st.cooldowns.rupture, COMBAT_RULES.ruptureRefundCd);
  return st;
}

// ---- passives ----
// A hero crit (normal hit or Rupture). Returns { runesGained, healPct }.
export function onCrit(st, ups) {
  const br = PASSIVES.bloodrush;
  st.bloodrush.stacks = Math.min(br.maxStacks, st.bloodrush.stacks + 1);
  st.bloodrush.timeLeft = br.duration;
  let gain = PASSIVES.runeHarvest.runesPerCrit;
  if (st.echoSigilLeft > 0 && st.buffs.frenzy > 0) { gain += 1; st.echoSigilLeft--; }
  const before = st.runes;
  st.runes = Math.min(MAX_RUNES, st.runes + gain);
  let healPct = PASSIVES.crimsonEdge.healPctOnCrit;
  if (st.buffs.frenzy > 0 && ups.has('hungrySigil')) healPct += UV.hungrySigilHeal;
  return { runesGained: st.runes - before, healPct };
}

// C3-2: one normal swing ended. landed = it hit at least one monster, crit = one of its hits crit (that crit gave its Rune already).
// Every PASSIVES.runeHarvest.hitsPerRune landed swings with no crit give +1 Rune (counted per swing, not per target). Returns the Runes gained.
export function onSwing(st, landed, crit) {
  if (!landed || crit) return 0;
  if (++st.hitRunes < PASSIVES.runeHarvest.hitsPerRune) return 0;
  st.hitRunes = 0;
  const before = st.runes; st.runes = Math.min(MAX_RUNES, st.runes + 1);
  return st.runes - before;
}
// C3-12: % of max HP healed by a landed normal hit that does not crit (Crimson Edge).
export const HIT_HEAL_PCT = PASSIVES.crimsonEdge.healPctOnHit;

// ---- HIT and FLEE (C3). mon = { type, level, boss } (a game monster). Chances are 0..1. ----
const above = (mon, heroLevel) => Math.max(0, (mon?.level ?? heroLevel) - heroLevel);
// The hero misses a monster: monster evasion + evaPerLevel x levels above the hero - hero HIT, 0..missCap.
export function missChance(hit, mon, heroLevel) {
  const eva = MONSTERS[mon?.type]?.eva ?? 0;
  return Math.min(HR.missCap, Math.max(0, eva + HR.evaPerLevel * above(mon, heroLevel) - (hit || 0))) / 100;
}
// The hero evades a monster attack: hero FLEE - monster accuracy (accPerLevel x levels above the hero, max accMax), 0..cap (bosses evadeCapBoss).
export function evadeChance(flee, mon, heroLevel) {
  const acc = Math.min(HR.accMax, HR.accPerLevel * above(mon, heroLevel)), cap = mon?.boss ? HR.evadeCapBoss : HR.evadeCap;
  return Math.min(cap, Math.max(0, (flee || 0) - acc)) / 100;
}

// First hit after Runeforge with Rune Thrift: +1 Rune.
export function onFirstHit(st) {
  if (!st.thriftReady) return 0;
  st.thriftReady = false;
  const before = st.runes; st.runes = Math.min(MAX_RUNES, st.runes + 1);
  return st.runes - before;
}

// Phantom Blade: every 5th hit while Runeforge runs. Call once per main hit.
export function phantomDue(st, ups) {
  if (!ups.has('phantomBlade') || st.buffs.runeforge <= 0) return false;
  st.forgeHits++;
  return st.forgeHits % UV.phantomEvery === 0;
}

// A kill. source = the last source that hit the monster ('rupture' | 'attack' | ...). Returns { runesGained, runeforgeReset }.
export function onKill(st, ups, source) {
  let runesGained = 0, runeforgeReset = false;
  if (source === 'rupture') {
    if (ups.has('runeRefund')) { const b = st.runes; st.runes = Math.min(MAX_RUNES, st.runes + UV.runeRefundRunes); runesGained = st.runes - b; }
    if (ups.has('overforge')) { st.cooldowns.runeforge = 0; runeforgeReset = true; }
  }
  return { runesGained, runeforgeReset };
}

// ---- damage to the hero: shield first, then the damage-reduction formula ----
// Returns { dmg (after reduction), absorbed, hpLoss }.
export function hurt(st, raw, stats) {
  const dmg = damageTaken(raw, stats);
  const absorbed = Math.min(st.buffs.shield, dmg);
  st.buffs.shield -= absorbed;
  if (st.buffs.shield <= 0) { st.buffs.shield = 0; st.shieldTime = 0; }
  return { dmg, absorbed, hpLoss: dmg - absorbed };
}

// Clear all buffs (hero died).
export function clearBuffs(st) {
  st.buffs.runeforge = st.buffs.frenzy = st.buffs.shield = st.buffs.tailwind = st.buffs.mend = 0; st.shieldTime = 0;
  st.hunger.stacks = 0; st.hunger.timeLeft = 0; // Mossguard's cooldown keeps running
  st.bloodrush.stacks = 0; st.bloodrush.timeLeft = 0;
  st.nextCrit = false; st.thriftReady = false; st.echoSigilLeft = 0; st.hitRunes = 0;
}

// ---- geometry ----
// facing 0 = north (-z); positive facing turns to the west (hero.js: atan2(-mx, -mz)).
export const facingDir = (f) => ({ x: -Math.sin(f), z: -Math.cos(f) });
export const facingTo = (dx, dz) => Math.atan2(-dx, -dz);
export function inArc(hx, hz, facing, arcDeg, range, m) {
  const dx = m.x - hx, dz = m.z - hz, d = Math.hypot(dx, dz);
  if (d > range + (m.r || 0)) return false;
  if (d < 1e-6) return true;
  const f = facingDir(facing);
  const cos = (dx * f.x + dz * f.z) / d;
  return cos >= Math.cos((arcDeg / 2) * Math.PI / 180);
}
