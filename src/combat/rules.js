// Pure combat rules (no DOM, no three.js) so node can test them. combat.js uses these for all the numbers.
// `ups` is the Set of chosen upgrade ids (game.progress.upgrades()).
import { PASSIVES, SKILLS, UPGRADE_VALUES as UV, COMBAT_RULES, UNIQUE_PASSIVES as UP, SKILL_STAGE, HIT_RULES as HR, MONSTERS } from '../config.js';
import { damageTaken, runeforgeEcho } from '../stats.js';

export const SKILL_IDS = Object.keys(SKILLS); // from the SKILLS registry (config.js): every skill, Blink included; the extension recipe is above SKILLS
export const MAX_RUNES = PASSIVES.runeHarvest.maxRunes;
export const SWING_HIT_AT = 0.4; // the hit lands at 40% of the swing
// Hero model with its own clips (HERO_MODELS.<id>.hitAt = { attack, attack2 }: fraction of the swing where the blade strikes): that fraction, else SWING_HIT_AT.
export const swingHitAt = (hitAt, role) => hitAt?.[role] ?? SWING_HIT_AT;
// Next normal-attack role. sw = { slash, step, t } (the state kept by combat.js, mutated). A hero with an attack3 clip: 3-hit combo A, B, C, A (attack, attack2, attack3),
// back to the first hit when sw.t <= 0 (comboT: swing period + resetS s after the last swing started); else the 2-step alternation attack, attack2 (no reset).
export function nextAttackRole(sw, hasAttack3, period, resetS) {
  if (hasAttack3) {
    if (sw.t <= 0) sw.step = 0;
    const role = ['attack', 'attack2', 'attack3'][sw.step]; sw.step = (sw.step + 1) % 3; sw.t = period + resetS; return role;
  }
  const role = sw.slash ? 'attack2' : 'attack'; sw.slash = !sw.slash; return role;
}
// Skill buff clip: Frenzy Sigil uses buff2 when the hero model has that clip; Runeforge and every other model use buff.
export const buffRole = (skill, hasBuff2) => (skill === 'frenzy' && hasBuff2) ? 'buff2' : 'buff';

export function makeState() {
  return {
    runes: 0,
    cooldowns: Object.fromEntries(SKILL_IDS.map(k => [k, 0])), // one entry per registry skill; all of them run all the time (also on the hidden skill page)
    cooldownMax: Object.fromEntries(SKILL_IDS.map(k => [k, SKILLS[k].cd])),
    buffs: { runeforge: 0, frenzy: 0, shield: 0, tailwind: 0, mend: 0, backstep: 0, flame: 0 }, // mend = Rune Mend heal time left; backstep = the next normal attack is boosted (s left); flame = Flame Edge time left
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
// cdr = cooldown reduction in % (C3 gear stat): every skill except those with `cdr: false` in the registry (Blink, Echo Call).
export const cdMax = (skill, ups, cdr = 0) => {
  const base = SKILLS[skill].cd, f = SKILLS[skill].cdr === false ? 1 : 1 - Math.max(0, cdr || 0) / 100;
  if (skill === 'frenzy') return (base - (ups.has('swiftSigil') ? UV.swiftSigilSec : 0)) * f;
  if (skill === 'rupture') return (base - (ups.has('quickRupture') ? UV.quickRuptureSec : 0)) * f;
  if (skill === 'blink') return base - (ups.has('quickStep') ? UV.quickStepSec : 0);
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
export const normalMult = (st) => (st.buffs.runeforge > 0 ? FORGE_ATK : 1) * (st.buffs.backstep > 0 ? SKILLS.backstep.nextMult : 1); // Backstep: x1.5 on the next normal attack
// Rune Nova: x MATK = base + perRune x Runes spent. Flame Edge burn per second of a hit that did `dmg`. Skills that scale with Echo power: x (1 + power / 100).
export const novaMult = (runes) => SKILLS.runeNova.base + SKILLS.runeNova.perRune * runes;
export const burnPerSec = (dmg) => Math.max(1, Math.round(dmg * UV.glyphPct));
export const echoPowerF = (power) => 1 + Math.max(0, power || 0) / 100;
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
// Per-skill rules (extension recipe: the comment above SKILLS in config.js). SKILL_CAN[id](st, echo, ups) = the resource check only; canUse adds the common rules.
const ctx = (echo) => !!echo?.shown;
export const SKILL_CAN = {
  blink: (st) => st.blinkCharges > 0,
  runeforge: (st) => st.runes >= SKILLS.runeforge.runes,
  frenzy: (st) => st.runes >= SKILLS.frenzy.runes,
  rupture: (st) => st.runes >= SKILLS.rupture.runesMin,
  echoCall: (st, echo) => !!echo && echo.stage >= SKILL_STAGE.echoCall && echo.active >= 1,
  runeMend: (st, echo) => !!echo && echo.stage >= SKILL_STAGE.runeMend && st.runes >= SKILLS.runeMend.runes,
  // build 1 steps 4 and 5: cooldown only, except the Rune costs; echo skills read echo.alive (echoes up) and echo.down (echoes downed) from combat.js
  // `ctx(echo)` = the game context (combat.js always gives `shown`): a bare call with no echo context casts none of them (same as Rune Mend), so the old AUTO tests keep their meaning.
  cycloneEdge: (st, echo) => ctx(echo), runeLunge: (st, echo) => ctx(echo), fangCombo: (st, echo) => ctx(echo), backstep: (st, echo) => ctx(echo), skyfallLeap: (st, echo) => ctx(echo),
  runeNova: (st, echo) => ctx(echo) && st.runes >= SKILLS.runeNova.runesMin,
  runeWard: (st, echo) => ctx(echo) && st.runes >= SKILLS.runeWard.runes,
  flameEdge: (st, echo) => ctx(echo), frostGlyph: (st, echo) => ctx(echo), starfallSigil: (st, echo) => ctx(echo),
  echoCommand: (st, echo) => ctx(echo) && (echo.alive ?? 0) >= 1,
  dreadMark: (st, echo) => ctx(echo), soulHarvest: (st, echo) => ctx(echo), abyssGrasp: (st, echo) => ctx(echo), sovereignDomain: (st, echo) => ctx(echo),
  echoBurst: (st, echo) => ctx(echo) && (echo.alive ?? 0) >= 1,
  shadeSwap: (st, echo) => ctx(echo) && (echo.alive ?? 0) >= 1,
  riseAgain: (st, echo) => ctx(echo) && (echo.down ?? 0) >= 1,
};
// echo = { stage, active, called, shown } (progress.stage(), number of active echoes, echoes called, ALL equipped skills of both pages). Echo Call and Rune Mend need
// their stage. With `shown` (combat.js always gives it), a loadout skill must be equipped on a page: manual casts and AUTO follow the same rule, and a skill on the
// hidden page is still equipped (AUTO can cast it). An 'echo' skill (kind in the registry) also needs a called echo, unless the registry says needsCalled: false.
export function canUse(st, skill, ups, echo) {
  const S = SKILLS[skill]; if (!S) return false;
  if (S.own) return SKILL_CAN[skill]?.(st, echo, ups) ?? false; // own button (Blink): not on a page
  if (echo?.shown && !echo.shown.includes(skill)) return false;
  if (st.cooldowns[skill] > 0) return false;
  if (S.kind === 'echo' && S.needsCalled !== false && !(echo?.called && echo.active >= 1)) return false;
  return SKILL_CAN[skill]?.(st, echo, ups) ?? false;
}

// AUTO hooks for skills beyond the built-in rules below: SKILL_AUTO[id](st, ups, near, echo) -> bool. Checked in registry order, after the built-in rules found nothing.
// near.n = monsters within the AUTO radius, echo.alive / echo.down = echoes up / downed (combat.js). Never: Blink, Echo Call, Shade Swap; Backstep only at low HP.
const nOf = (near) => near.n ?? (near.any ? 1 : 0);
export const SKILL_AUTO = {
  cycloneEdge: (st, ups, near) => nOf(near) >= 2 || !!near.boss,
  runeLunge: () => true,
  fangCombo: () => true,
  backstep: (st, ups, near) => near.hpPct < 45,
  skyfallLeap: (st, ups, near) => nOf(near) >= 3 || !!near.boss,
  runeNova: (st, ups, near) => st.runes >= 3 && nOf(near) >= 3,
  runeWard: (st, ups, near) => near.hpPct < SKILLS.runeWard.autoHpPct && st.buffs.shield <= 0,
  flameEdge: (st) => st.buffs.flame <= 0,
  frostGlyph: (st, ups, near) => nOf(near) >= 2 || !!near.boss,
  starfallSigil: (st, ups, near) => nOf(near) >= 3 || !!near.boss,
  echoCommand: () => true,
  dreadMark: (st, ups, near) => !!near.boss || nOf(near) >= 2,
  soulHarvest: (st, ups, near) => nOf(near) >= 2,
  echoBurst: (st, ups, near, echo) => nOf(near) >= 3 && (echo?.alive ?? 0) >= 2,
  abyssGrasp: (st, ups, near) => nOf(near) >= 3,
  sovereignDomain: (st, ups, near) => !!near.boss || nOf(near) >= 3,
  riseAgain: (st, ups, near, echo) => (echo?.down ?? 0) >= 2 || ((echo?.down ?? 0) >= 1 && !!near.boss),
};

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
  for (const k of SKILL_IDS) if (SKILL_AUTO[k] && canUse(st, k, ups, echo) && SKILL_AUTO[k](st, ups, near, echo)) return k;
  return null;
}

// A barrier (Ward Sigil, Rune Mend, Mossguard): the larger amount wins and keeps the longer time; barriers never add up.
export function giveBarrier(st, amount, sec) {
  if (!(amount > 0) || amount < st.buffs.shield) return 0; // a weaker barrier changes nothing
  st.buffs.shield = amount; st.shieldTime = Math.max(st.shieldTime, sec);
  return amount;
}

// Pay for a skill and set its buffs. Returns { ok, runesSpent, shield } (shield = amount given by Ward Sigil).
// SKILL_CAST[id](st, ups, maxHp, echo) -> { runesSpent?, shield? }: pays, sets the buffs and the cooldown (canUse was already checked).
const castCd = (id) => (st, ups) => { st.cooldowns[id] = cdMax(id, ups, st.cdr); return {}; };
export const SKILL_CAST = {
  runeforge(st, ups) {
    const runesSpent = SKILLS.runeforge.runes; st.runes -= runesSpent;
    st.buffs.runeforge = duration('runeforge', ups); st.thriftReady = ups.has('runeThrift'); st.forgeHits = 0;
    st.cooldowns.runeforge = cdMax('runeforge', ups, st.cdr);
    return { runesSpent };
  },
  frenzy(st, ups, maxHp) {
    const runesSpent = SKILLS.frenzy.runes; st.runes -= runesSpent; let shield = 0;
    st.buffs.frenzy = duration('frenzy', ups); st.echoSigilLeft = ups.has('echoSigil') ? UV.echoSigilCrits : 0;
    if (ups.has('wardSigil')) shield = giveBarrier(st, Math.round(maxHp * UV.wardPct), UV.wardSec);
    st.cooldowns.frenzy = cdMax('frenzy', ups, st.cdr);
    return { runesSpent, shield };
  },
  rupture(st, ups) {
    const runesSpent = st.runes; st.runes = 0; // all Runes
    st.cooldowns.rupture = cdMax('rupture', ups, st.cdr);
    return { runesSpent };
  },
  blink(st, ups) {
    st.blinkCharges--;
    if (st.cooldowns.blink <= 0) st.cooldowns.blink = cdMax('blink', ups);
    st.nextCrit = true;
    if (ups.has('tailwind')) st.buffs.tailwind = UV.tailwindSec;
    return {};
  },
  echoCall(st, ups) {
    st.cooldowns.echoCall = cdMax('echoCall', ups); // no Rune cost
    return {};
  },
  runeMend(st, ups, maxHp) {
    const m = SKILLS.runeMend, runesSpent = m.runes; st.runes -= runesSpent;
    st.buffs.mend = m.duration; // the heal comes from mendStep while this runs
    const shield = giveBarrier(st, Math.round(maxHp * m.barrierPct / 100), m.barrierSec);
    st.cooldowns.runeMend = cdMax('runeMend', ups, st.cdr);
    return { runesSpent, shield };
  },
  // build 1 steps 4 and 5: most only start the cooldown (the moves and damage are in combat.js SKILL_FX)
  cycloneEdge: castCd('cycloneEdge'), runeLunge: castCd('runeLunge'), fangCombo: castCd('fangCombo'), skyfallLeap: castCd('skyfallLeap'),
  frostGlyph: castCd('frostGlyph'), starfallSigil: castCd('starfallSigil'),
  echoCommand: castCd('echoCommand'), dreadMark: castCd('dreadMark'), soulHarvest: castCd('soulHarvest'), echoBurst: castCd('echoBurst'),
  abyssGrasp: castCd('abyssGrasp'), shadeSwap: castCd('shadeSwap'), sovereignDomain: castCd('sovereignDomain'), riseAgain: castCd('riseAgain'),
  backstep(st, ups) { st.buffs.backstep = SKILLS.backstep.nextSec; st.cooldowns.backstep = cdMax('backstep', ups, st.cdr); return {}; },
  flameEdge(st, ups) { st.buffs.flame = SKILLS.flameEdge.duration; st.cooldowns.flameEdge = cdMax('flameEdge', ups, st.cdr); return {}; },
  runeNova(st, ups) { const runesSpent = st.runes; st.runes = 0; st.cooldowns.runeNova = cdMax('runeNova', ups, st.cdr); return { runesSpent }; }, // all Runes, like Rupture
  runeWard(st, ups, maxHp) {
    const w = SKILLS.runeWard, runesSpent = w.runes; st.runes -= runesSpent;
    const shield = giveBarrier(st, Math.round(maxHp * w.barrierPct / 100), w.barrierSec); // the larger barrier wins
    st.cooldowns.runeWard = cdMax('runeWard', ups, st.cdr);
    return { runesSpent, shield };
  },
};
export function cast(st, skill, ups, maxHp, echo) {
  if (!canUse(st, skill, ups, echo) || !SKILL_CAST[skill]) return { ok: false, runesSpent: 0, shield: 0 };
  const r = SKILL_CAST[skill](st, ups, maxHp, echo);
  return { ok: true, runesSpent: r.runesSpent || 0, shield: r.shield || 0 };
}

// Time passes. Returns true when stats mods changed (a buff or stack ended).
export function tick(st, dt, ups) {
  const stacks0 = st.bloodrush.stacks, frenzy0 = st.buffs.frenzy > 0;
  const hunger0 = st.hunger.stacks;
  for (const k of SKILL_IDS) if (!SKILLS[k].own) st.cooldowns[k] = Math.max(0, st.cooldowns[k] - dt); // every skill runs, also on the hidden page (Blink has charges, below)
  st.mossCd = Math.max(0, st.mossCd - dt);
  if (st.hunger.stacks > 0 && (st.hunger.timeLeft -= dt) <= 0) { st.hunger.stacks = 0; st.hunger.timeLeft = 0; }
  if (st.blinkCharges < maxCharges(ups)) {
    st.cooldowns.blink = Math.max(0, st.cooldowns.blink - dt);
    if (st.cooldowns.blink <= 0) { st.blinkCharges++; if (st.blinkCharges < maxCharges(ups)) st.cooldowns.blink = cdMax('blink', ups); }
  } else st.cooldowns.blink = 0;
  for (const k of ['runeforge', 'frenzy', 'tailwind', 'backstep', 'flame']) st.buffs[k] = Math.max(0, st.buffs[k] - dt);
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
  st.buffs.runeforge = st.buffs.frenzy = st.buffs.shield = st.buffs.tailwind = st.buffs.mend = st.buffs.backstep = st.buffs.flame = 0; st.shieldTime = 0;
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
