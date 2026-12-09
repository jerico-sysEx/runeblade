// Pure combat rules (no DOM, no three.js) so node can test them. combat.js uses these for all the numbers.
// `ups` is the Set of chosen upgrade ids (game.progress.upgrades()).
import { PASSIVES, SKILLS, UPGRADE_VALUES as UV, COMBAT_RULES } from '../config.js';
import { damageTaken, runeforgeEcho } from '../stats.js';

export const SKILL_IDS = ['runeforge', 'frenzy', 'rupture', 'blink', 'echoCall'];
export const MAX_RUNES = PASSIVES.runeHarvest.maxRunes;
export const SWING_HIT_AT = 0.4; // the hit lands at 40% of the swing

export function makeState() {
  return {
    runes: 0,
    cooldowns: { runeforge: 0, frenzy: 0, rupture: 0, blink: 0, echoCall: 0 },
    cooldownMax: { runeforge: SKILLS.runeforge.cd, frenzy: SKILLS.frenzy.cd, rupture: SKILLS.rupture.cd, blink: SKILLS.blink.cd, echoCall: SKILLS.echoCall.cd },
    buffs: { runeforge: 0, frenzy: 0, shield: 0, tailwind: 0 },
    shieldTime: 0,
    bloodrush: { stacks: 0, timeLeft: 0 },
    blinkCharges: 1,
    nextCrit: false,     // Blink Step: the next hit always crits
    thriftReady: false,  // Rune Thrift: first hit after Runeforge gives 1 Rune
    echoSigilLeft: 0,    // Echo Sigil: crits that still give an extra Rune
    forgeHits: 0,        // Phantom Blade hit counter
  };
}

// ---- numbers that upgrades change ----
export const cdMax = (skill, ups) => {
  const base = SKILLS[skill].cd;
  if (skill === 'frenzy') return base - (ups.has('swiftSigil') ? UV.swiftSigilSec : 0);
  if (skill === 'rupture') return base - (ups.has('quickRupture') ? UV.quickRuptureSec : 0);
  if (skill === 'blink') return base - (ups.has('quickStep') ? UV.quickStepSec : 0);
  return base;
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
  for (const k of SKILL_IDS) { st.cooldownMax[k] = cdMax(k, ups); if (st.cooldowns[k] > st.cooldownMax[k]) st.cooldowns[k] = st.cooldownMax[k]; }
  st.blinkCharges = Math.min(st.blinkCharges, maxCharges(ups));
}

// ---- buffs that feed stats.derive ----
export function statMods(st, ups) {
  const f = st.buffs.frenzy > 0;
  return {
    atkPct: 0, // Runeforge's +40% is applied to normal attacks only (normalMult), not here, so Rupture is not boosted
    aps: st.bloodrush.stacks * PASSIVES.bloodrush.apsPerStack + (f ? SKILLS.frenzy.aps : 0),
    critChance: f ? SKILLS.frenzy.critChance : 0,
    critDmg: f ? frenzyCritDmg(ups) : 0,
  };
}

// ---- skills ----
// echo = { stage, active } (progress.stage(), number of active echoes): only Echo Call reads it.
export function canUse(st, skill, ups, echo) {
  if (skill === 'blink') return st.blinkCharges > 0;
  if (st.cooldowns[skill] > 0) return false;
  if (skill === 'runeforge') return st.runes >= SKILLS.runeforge.runes;
  if (skill === 'frenzy') return st.runes >= SKILLS.frenzy.runes;
  if (skill === 'rupture') return st.runes >= SKILLS.rupture.runesMin;
  if (skill === 'echoCall') return !!echo && echo.stage >= 1 && echo.active >= 1;
  return false;
}

// Auto-skills (game.settings.autoSkills). near = { any: live monster within 5 m, boss: boss near }. Never Blink.
export function autoSkill(st, ups, near) {
  if (!near?.any) return null;
  if (canUse(st, 'frenzy', ups)) return 'frenzy';
  if (canUse(st, 'runeforge', ups) && st.cooldowns.frenzy > 0) return 'runeforge';
  const bothOn = st.buffs.runeforge > 0 && st.buffs.frenzy > 0;
  if (canUse(st, 'rupture', ups) && (st.runes >= MAX_RUNES || (near.boss && bothOn && st.runes >= 3))) return 'rupture';
  return null;
}

// Pay for a skill and set its buffs. Returns { ok, runesSpent, shield } (shield = amount given by Ward Sigil).
export function cast(st, skill, ups, maxHp, echo) {
  if (!canUse(st, skill, ups, echo)) return { ok: false, runesSpent: 0, shield: 0 };
  let runesSpent = 0, shield = 0;
  if (skill === 'runeforge') {
    runesSpent = SKILLS.runeforge.runes; st.runes -= runesSpent;
    st.buffs.runeforge = duration('runeforge', ups); st.thriftReady = ups.has('runeThrift'); st.forgeHits = 0;
    st.cooldowns.runeforge = cdMax('runeforge', ups);
  } else if (skill === 'frenzy') {
    runesSpent = SKILLS.frenzy.runes; st.runes -= runesSpent;
    st.buffs.frenzy = duration('frenzy', ups); st.echoSigilLeft = ups.has('echoSigil') ? UV.echoSigilCrits : 0;
    if (ups.has('wardSigil')) { shield = Math.round(maxHp * UV.wardPct); st.buffs.shield = shield; st.shieldTime = UV.wardSec; }
    st.cooldowns.frenzy = cdMax('frenzy', ups);
  } else if (skill === 'rupture') {
    runesSpent = st.runes; st.runes = 0; // all Runes
    st.cooldowns.rupture = cdMax('rupture', ups);
  } else if (skill === 'blink') {
    st.blinkCharges--;
    if (st.cooldowns.blink <= 0) st.cooldowns.blink = cdMax('blink', ups);
    st.nextCrit = true;
    if (ups.has('tailwind')) st.buffs.tailwind = UV.tailwindSec;
  } else if (skill === 'echoCall') {
    st.cooldowns.echoCall = cdMax('echoCall', ups); // no Rune cost
  }
  return { ok: true, runesSpent, shield };
}

// Time passes. Returns true when stats mods changed (a buff or stack ended).
export function tick(st, dt, ups) {
  const stacks0 = st.bloodrush.stacks, frenzy0 = st.buffs.frenzy > 0;
  for (const k of ['runeforge', 'frenzy', 'rupture', 'echoCall']) st.cooldowns[k] = Math.max(0, st.cooldowns[k] - dt);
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
  return stacks0 !== st.bloodrush.stacks || frenzy0 !== (st.buffs.frenzy > 0);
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
  st.buffs.runeforge = st.buffs.frenzy = st.buffs.shield = st.buffs.tailwind = 0; st.shieldTime = 0;
  st.bloodrush.stacks = 0; st.bloodrush.timeLeft = 0;
  st.nextCrit = false; st.thriftReady = false; st.echoSigilLeft = 0;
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
