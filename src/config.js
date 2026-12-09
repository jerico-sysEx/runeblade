// All tunable numbers in one place. Change balance here, not in the modules.

export const HERO = {
  baseAtk: 20, baseCrit: 10, baseCritDmg: 150, baseAps: 1.0, // attacks per second
  apsCap: 3.0, critCap: 100,
  baseHp: 100, hpPerLevel: 10,
  moveSpeed: 5.5,            // m/s
  attackRange: 2.6, attackArcDeg: 120,
  height: 2.47,              // model height incl. sword (for camera framing)
};

// Stat point multipliers (stats.js derive) and the damage-reduction cap in percent.
export const STAT_RULES = { strAtk: 2, agiAps: 0.01, lukCrit: 0.5, dexCritDmg: 2, vitHp: 12, vitReduction: 0.2, reductionCap: 60 };
export const STAT_INFO = {
  str: { label: 'STR', per: `+${STAT_RULES.strAtk} ATK` },
  agi: { label: 'AGI', per: `+${STAT_RULES.agiAps * 100}% attack speed` },
  luk: { label: 'LUK', per: `+${STAT_RULES.lukCrit}% crit chance` },
  dex: { label: 'DEX', per: `+${STAT_RULES.dexCritDmg}% crit damage` },
  vit: { label: 'VIT', per: `+${STAT_RULES.vitHp} max HP, +${STAT_RULES.vitReduction}% damage reduction` },
};
export const STAT_START = 1, STAT_MAX = 99, POINTS_PER_LEVEL = 5, MAX_LEVEL = 40;

// XP needed to go from level L to L+1
export const xpToNext = L => Math.round(40 * Math.pow(L, 1.55));

export const PASSIVES = {
  keenEdge: { critChance: 15, critDmg: 50 },           // +15% crit chance, crit damage 150% -> 200%
  bloodrush: { apsPerStack: 0.04, maxStacks: 10, duration: 4 },
  runeHarvest: { runesPerCrit: 1, maxRunes: 5 },
  crimsonEdge: { healPctOnCrit: 2 },
};

export const SKILLS = {
  runeforge: { name: 'Runeforge', runes: 2, cd: 20, duration: 10, atkBonus: 0.40, echoPct: 0.50 },
  frenzy:    { name: 'Frenzy Sigil', runes: 3, cd: 30, duration: 8, critChance: 30, critDmg: 50, aps: 0.50 },
  rupture:   { name: 'Rune Rupture', runesMin: 1, cd: 6, perRune: 0.60, range: 3.2, arcDeg: 140 },
  blink:     { name: 'Blink Step', cd: 5, distance: 6, invuln: 0.35 },
  echoCall:  { name: 'Echo Call', cd: 3 },   // Batch C1: call / recall the active echoes (no Rune cost)
};

// Numbers that upgrades change (rules.js, stats.js, combat.js, hero.js). The texts in UPGRADES below must match.
export const UPGRADE_VALUES = {
  twinEchoPct: 0.75, longForgeSec: 4, sparkEchoCrit: 25, phantomEvery: 5, phantomMult: 1.5,
  wideSigilSec: 3, swiftSigilSec: 6, wardPct: 0.10, wardSec: 4, crimsonPeakCritDmg: 80, echoSigilCrits: 3, hungrySigilHeal: 1,
  quickRuptureSec: 2, deepRunesPerRune: 0.8, runeRefundRunes: 2, glyphPct: 0.2,
  quickStepSec: 1, runeTrailPct: 0.4, longShadowSec: 0.3, tailwindSec: 3, tailwindSpeed: 1.2, twinStepCharges: 2, killingStepMult: 1.5,
};

// Combat feel and hero rules (combat.js). Times in seconds.
export const COMBAT_RULES = {
  regenPct: 0.04, regenDelay: 5,        // out of combat: 4% max HP per second after 5 s without damage
  autoSkillRadius: 5, respawnDelay: 3,
  hitStop: 0.06, hitStopBoss: 0.03, hitStopHero: 0.05, // freeze on a crit / Rupture hit; hero scale during the freeze
  critShake: 0.06, ruptureShake: 0.22, shakeDecay: 0.9,
  trailFade: 0.15, ruptureRefundCd: 1, // Rupture with no target: cooldown 1 s, Runes back
};

// Upgrade forks (approved by Jerico 2026-12-09). Key: `${skill}.${tier}` -> 0|1 chosen option.
export const UPGRADES = {
  runeforge: {
    10: [{ id: 'twinEcho', name: 'Twin Echo', text: 'Echo strikes at 75% instead of 50%.' },
         { id: 'longForge', name: 'Long Forge', text: 'Runeforge lasts 4 s longer.' }],
    20: [{ id: 'sparkEcho', name: 'Spark Echo', text: 'Echo strikes have +25% crit chance.' },
         { id: 'runeThrift', name: 'Rune Thrift', text: 'The first hit after casting gives 1 Rune.' }],
    30: [{ id: 'phantomBlade', name: 'Phantom Blade', text: 'Every 5th hit sends a spectral slash for 150%.' },
         { id: 'overforge', name: 'Overforge', text: 'A Rune Rupture kill resets the Runeforge cooldown.' }],
  },
  frenzy: {
    10: [{ id: 'wideSigil', name: 'Wide Sigil', text: 'Frenzy Sigil lasts 3 s longer.' },
         { id: 'hungrySigil', name: 'Hungry Sigil', text: 'During Frenzy, crits heal 1% max HP more.' }],
    20: [{ id: 'swiftSigil', name: 'Swift Sigil', text: 'Cooldown 6 s shorter.' },
         { id: 'wardSigil', name: 'Ward Sigil', text: 'Casting gives a shield of 10% max HP for 4 s.' }],
    30: [{ id: 'crimsonPeak', name: 'Crimson Peak', text: 'Crit damage bonus +50% becomes +80%.' },
         { id: 'echoSigil', name: 'Echo Sigil', text: 'The first 3 crits give 1 extra Rune each.' }],
  },
  rupture: {
    10: [{ id: 'burningGlyph', name: 'Burning Glyph', text: 'Leaves a burning glyph for 3 s (20% per second).' },
         { id: 'cleavingRupture', name: 'Cleaving Rupture', text: 'Nearby enemies take 50% of the damage.' }],
    20: [{ id: 'runeRefund', name: 'Rune Refund', text: 'Refunds 2 Runes on a kill.' },
         { id: 'quickRupture', name: 'Quick Rupture', text: 'Cooldown 2 s shorter.' }],
    30: [{ id: 'deepRunes', name: 'Deep Runes', text: '+60% per Rune becomes +80%.' },
         { id: 'gravityRupture', name: 'Gravity Rupture', text: 'Pulls nearby enemies in before the hit.' }],
  },
  blink: {
    10: [{ id: 'quickStep', name: 'Quick Step', text: 'Cooldown 1 s shorter.' },
         { id: 'runeTrail', name: 'Rune Trail', text: 'Enemies on the path take 40%.' }],
    20: [{ id: 'longShadow', name: 'Long Shadow', text: 'Invulnerable 0.3 s longer.' },
         { id: 'tailwind', name: 'Tailwind', text: '+20% move speed for 3 s after Blink.' }],
    30: [{ id: 'twinStep', name: 'Twin Step', text: '2 charges.' },
         { id: 'killingStep', name: 'Killing Step', text: 'The guaranteed crit after Blink deals +50% damage.' }],
  },
};

// Areas: z grows to the south. Meadow south, Forest middle, Ruins north. World is 300 x 300 m centred on 0,0.
export const WORLD = { size: 300, camp: { x: 10, z: 118 } };
export const AREAS = {
  meadow: { name: 'Sunmeadow Fields', levels: [1, 10] },
  forest: { name: 'Mossveil Wood', levels: [10, 20] },
  ruins:  { name: 'Emberfall Ruins', levels: [20, 30] },
};

// Monster types. hp/atk are per-level formulas in monsters.js using these factors.
export const MONSTERS = {
  puffcap:      { name: 'Puffcap', area: 'meadow', levels: [1, 4], hp: 1.0, atk: 1.0, speed: 2.6, aggro: 7, kind: 'melee' },
  burrbit:      { name: 'Burrbit', area: 'meadow', levels: [4, 8], hp: 1.2, atk: 1.2, speed: 3.4, aggro: 8, kind: 'melee' },
  mossback:     { name: 'Mossback', area: 'meadow', levels: [10, 10], hp: 14, atk: 2.2, speed: 2.2, aggro: 10, kind: 'boss', respawn: 120 },
  barkling:     { name: 'Barkling', area: 'forest', levels: [10, 14], hp: 1.3, atk: 1.1, speed: 2.8, aggro: 8, kind: 'melee' },
  gloomwisp:    { name: 'Gloomwisp', area: 'forest', levels: [14, 18], hp: 0.9, atk: 1.3, speed: 3.0, aggro: 11, kind: 'ranged' },
  elderBarkling:{ name: 'Elder Barkling', area: 'forest', levels: [20, 20], hp: 16, atk: 2.4, speed: 2.4, aggro: 11, kind: 'boss', respawn: 120 },
  graveThrall:  { name: 'Grave Thrall', area: 'ruins', levels: [20, 23], hp: 1.2, atk: 1.1, speed: 3.0, aggro: 9, kind: 'melee' },
  hexCaller:    { name: 'Hex Caller', area: 'ruins', levels: [24, 27], hp: 1.0, atk: 1.4, speed: 2.6, aggro: 12, kind: 'ranged' },
  boneGuard:    { name: 'Bone Guard', area: 'ruins', levels: [26, 29], hp: 1.6, atk: 1.3, speed: 2.8, aggro: 9, kind: 'melee' },
  graveKnight:  { name: 'Grave Knight', area: 'ruins', levels: [30, 30], hp: 18, atk: 2.6, speed: 2.6, aggro: 12, kind: 'boss', respawn: 120 },
};
export const monsterHp = (lvl, f) => Math.round((45 + 24 * lvl + 1.2 * lvl * lvl) * f);
export const monsterAtk = (lvl, f) => Math.round((5 + 2.4 * lvl) * f);
export const monsterXp = (lvl, boss) => Math.round((10 + 5 * lvl) * (boss ? 15 : 1));
export const MONSTER_RULES = { respawn: 15, activeRadius: 45, maxActive: 15, leash: 22, attackInterval: 1.6, telegraph: 0.5,
  bossInterval: 4, bossTelegraph: 0.8, orbSpeed: 6, respawnGuard: 6, returnRegen: 0.3 };

export const CAMERA = { pitch: 45, heroShareFar: 0.15, heroShareNear: 0.40, defaultT: 0.5 };

// ---------------------------------------------------------------- equipment and loot (Batch B, approved by Jerico 2026-12-09)
// Rune Echoes (Batch C) are NOT loot: they will come from echoes.js on 'bossDeath', never from these tables.
// Values are for an Epic item at ITEM_RULES.refLevel with the best roll. Percent stats are percent points.
// main = value as a slot's primary stat, sub = value as a random secondary stat (null = never rolls there).
// active: false = kept for a later batch: never rolled, and removed from loaded items until it is active.
export const AFFIXES = {
  atkFlat:      { label: 'Attack', unit: '', int: true, main: 17, sub: null },
  atkPct:       { label: 'Attack', unit: '%', main: null, sub: 3.5 },
  dmgReduction: { label: 'Defense', unit: '%', main: 3.5, sub: 1.5 },     // shown as Defense, works as damage reduction
  maxHp:        { label: 'Max HP', unit: '', int: true, main: 60, sub: 25 },
  aps:          { label: 'Attack speed', unit: '%', main: 5, sub: 2.5 },
  moveSpeed:    { label: 'Move speed', unit: '%', main: 8, sub: 4 },
  magic:        { label: 'Magic power', unit: '%', main: 15, sub: 5 },  // = Rune skill damage now (Rupture, Cleaving, Burning Glyph, Rune Trail); later spells read it too
  critChance:   { label: 'Crit chance', unit: '%', main: 3, sub: 1.8 },
  critDmg:      { label: 'Crit damage', unit: '%', main: 13, sub: 6 },
  lifesteal:    { label: 'Lifesteal', unit: '%', main: null, sub: 1.2 },
  healPower:    { label: 'Heal power', unit: '%', main: null, sub: 10 },
  echoPower:    { label: 'Echo power', unit: '%', main: null, sub: 10 },  // Batch C1: +% echo damage and echo max HP
};
// Slot order = Bag panel order. main = primary affix key.
export const SLOTS = {
  weapon:   { name: 'Weapon', main: 'atkFlat' },
  helmet:   { name: 'Helmet', main: 'dmgReduction' },
  chest:    { name: 'Chest Armor', main: 'maxHp' },
  gloves:   { name: 'Gloves', main: 'aps' },
  boots:    { name: 'Boots', main: 'moveSpeed' },
  necklace: { name: 'Necklace', main: 'magic' },
  ring:     { name: 'Ring', main: 'critChance' },
  charm:    { name: 'Charm', main: 'critDmg' },
};
// w = drop weight on normal kills (casual review 2026-12-09: 30/27/25/12/6), f = value factor, subs = number of secondary stats, salvage = Rune Shards (x item level factor).
export const RARITIES = {
  common:    { name: 'Common', color: '#c9d1db', w: 30, f: 0.55, subs: 0, salvage: 1 },
  uncommon:  { name: 'Uncommon', color: '#5be08a', w: 27, f: 0.7, subs: 1, salvage: 3 },
  rare:      { name: 'Rare', color: '#4aa8ff', w: 25, f: 0.85, subs: 2, salvage: 8 },
  epic:      { name: 'Epic', color: '#b67bff', w: 12, f: 1.0, subs: 3, salvage: 20 },
  legendary: { name: 'Legendary', color: '#ff9a2e', w: 6, f: 1.15, subs: 3, salvage: 45 },
  mythic:    { name: 'Mythic', color: '#ff4d5e', w: 0, f: 1.3, subs: 4, salvage: 100, active: false }, // reserved for endgame
};
export const ITEM_RULES = {
  refLevel: 30,            // item level where values = the AFFIXES table (the highest monster level now)
  minLevelF: 0.25,         // level factor = minLevelF + (1 - minLevelF) * ilvl / refLevel
  maxIlvl: 40, rollMin: 0.7, // value = table x level factor x rarity f x roll (rollMin..1)
  bagSize: 60, pickupRadius: 1.5,
  groundMax: 12,           // more Common-Epic items than this on the ground: the lowest is salvaged (with a toast)
  groundShown: 60,         // items drawn on the ground; protected items above this wait in the save and appear as room frees up
  caps: { lifesteal: 5, moveSpeed: 30 },   // gear totals
  uniqueColor: '#ffd65a', uniqueSalvage: 60,
  salvageLevelF: 20,       // shards = rarity salvage x (1 + ilvl / salvageLevelF), rounded
};
// Loot tables per monster type. Missing fields come from `default`. slots = weights (a missing slot = 1).
// items = item rolls per kill (default 1). Bosses: chance 1, 2 items, rarity = their own weights (Rare+ only),
// unique = UNIQUES key (first kill always, then uniqueChance). Casual review 2026-12-09: normal chance 0.40, boss 2 items 60/30/10, repeat unique 0.5.
export const LOOT_TABLES = {
  default:       { chance: 0.40, items: 1, slots: {} },
  puffcap:       { slots: { charm: 1.5, necklace: 1.5 } },
  burrbit:       { slots: { boots: 1.5, gloves: 1.5 } },
  barkling:      { slots: { chest: 1.5, helmet: 1.5 } },
  gloomwisp:     { slots: { necklace: 2, ring: 1.5 } },
  graveThrall:   { slots: { weapon: 1.5, gloves: 1.5 } },
  hexCaller:     { slots: { necklace: 2, charm: 1.5 } },
  boneGuard:     { slots: { helmet: 2, chest: 1.5 } },
  mossback:      { chance: 1, items: 2, rarity: { rare: 60, epic: 30, legendary: 10 }, unique: 'mossheart', uniqueChance: 0.5 },
  elderBarkling: { chance: 1, items: 2, rarity: { rare: 60, epic: 30, legendary: 10 }, unique: 'barkwhisper', uniqueChance: 0.5 },
  graveKnight:   { chance: 1, items: 2, rarity: { rare: 60, epic: 30, legendary: 10 }, unique: 'gravebrand', uniqueChance: 0.5 },
};
// Area uniques: fixed stats, rebuilt from this table on load. passive = id of a future unique passive (none exist yet).
export const UNIQUES = {
  mossheart:   { name: 'Mossheart Plate', slot: 'chest', ilvl: 10, passive: null, main: 38, subs: { healPower: 7, dmgReduction: 1, lifesteal: 0.7 } },
  barkwhisper: { name: 'Barkwhisper Pendant', slot: 'necklace', ilvl: 20, passive: null, main: 15, subs: { critChance: 2, healPower: 10, moveSpeed: 4 } },
  gravebrand:  { name: 'Gravebrand', slot: 'weapon', ilvl: 30, passive: null, main: 20, subs: { critDmg: 8, lifesteal: 1.6, atkPct: 4.5 } },
};
// ---------------------------------------------------------------- Rune Echoes and awakening (Batch C1, approved by Jerico 2026-12-09)
// Casual rules: no excessive farming. Echoes are not loot (never in LOOT_TABLES / rollDrops).
export const ECHO_RULES = {
  chanceNormal: 0.05, chanceBoss: 1,  // extraction chance on a kill (any killer), also before summoning is unlocked
  maxLevel: 10,
  xpToNext: L => 15 * L,              // echo XP points from level L to L+1 (total to level 10 = 675)
  killXp: 1, bossKillXp: 10,          // to each echo in the active slots, per kill (any killer)
  dupXp: 20, bossDupXp: 60,           // an extraction of an echo already in the roster feeds that echo
  levelPower: 0.035,                  // +3.5 % echo damage and max HP per level above 1 (level 10 = x1.315)
  recover: 20,                        // s: a downed echo comes back next to the hero
  follow: 2.6,                        // m behind the hero (formation slots)
  leash: 14, teleport: 25,            // m from the hero: drop the target / teleport next to the hero
  engageRadius: 10, targetMemory: 3,  // echoes attack the hero's last hit target (3 s) or the nearest aggro monster within 10 m of the hero
  thinkHz: 10,                        // target search rate
  speedMult: 1.1, sprintMult: 1.5,    // x hero move speed; sprint when farther than 2 x follow
  maxRigs: 15,                        // monsters + echoes with a rig (MONSTER_RULES.maxActive)
  viewRadius: 25,                     // monsters within this of the hero, or in a fight, keep their rig before an echo gets one
};
// Roles. dps = single-target DPS as a share of the hero's normal-attack DPS (ATK x attack speed x average crit, no buffs),
// so the share stays the same at every hero level (echo-sim 2026-12-09). Per-hit damage = that DPS spread over `interval`
// (boss: over its hits and its slam). Echoes do not crit. hp = share of hero max HP.
// Targets (Jerico 2026-12-09): 1 / 2 / 3 / 4 damage echoes = 10-15 / 20-25 / 30-40 / 40-50 % of hero DPS (echo level 3-10, no Echo power gear).
export const ECHO_ROLES = {
  melee:  { name: 'Melee',  dps: 0.095, interval: 1.2, range: 1.9, hp: 0.5 },
  ranged: { name: 'Ranged', dps: 0.095, interval: 1.6, range: 7, hp: 0.35 },
  tank:   { name: 'Tank',   dps: 0.05,  interval: 1.4, range: 1.9, hp: 1.2, reduction: 30, taunt: { every: 8, radius: 6, time: 4 } },
  healer: { name: 'Healer', dps: 0.035, interval: 1.6, range: 6, hp: 0.4, heal: { every: 2.5, pct: 2 } }, // % of the target's max HP: hero below 90 %, else the lowest echo below 70 %
  boss:   { name: 'Boss',   dps: 0.095, interval: 1.4, range: 2.2, hp: 0.8, slam: { every: 7, radius: 3, mult: 2 } }, // slam = 2 hits' damage on all monsters in radius
};
// Echo role by source monster type (all 10 types can give an echo).
export const ECHO_SOURCES = {
  puffcap: 'healer', burrbit: 'melee', barkling: 'melee', gloomwisp: 'ranged', graveThrall: 'melee', hexCaller: 'ranged', boneGuard: 'tank',
  mossback: 'boss', elderBarkling: 'boss', graveKnight: 'boss',
};
export const ECHO_LOOK = { color: '#3fd8ff', bossScale: 0.6 };
// Awakening stages (Jerico 2026-12-09): each needs the level and the boss kill (or the trial). Old saves keep every skill and fork.
export const AWAKENING = [
  { id: 'runeKnight',    name: 'Rune Knight',    level: 1,  boss: null,            slots: 3, echoes: 0 },
  { id: 'runeAwakening', name: 'Rune Awakening', level: 10, boss: 'mossback',      slots: 4, echoes: 1 }, // 4th skill slot + Echo Call
  { id: 'soulAwakening', name: 'Soul Awakening', level: 20, boss: 'elderBarkling', slots: 4, echoes: 2 },
  { id: 'runeAscension', name: 'Rune Ascension', level: 30, boss: 'graveKnight',   slots: 4, echoes: 3 },
  { id: 'runeSovereign', name: 'Rune Sovereign', level: 40, trial: true,           slots: 4, echoes: 4, aura: true }, // 4th echo: subject to the perf check
];
// Awakening Trial: a stronger Grave Knight echo, started from the Echoes panel (L40 + Rune Ascension), not in the camp.
// Loot: the normal Grave Knight table at level 30 (no item level above 30 in C1).
export const TRIAL = { name: 'Sovereign Echo', base: 'graveKnight', level: 40, hpMult: 1.0, atkMult: 0.85, campDist: 25, failDist: 40, lootLevel: 30 }; // casual: tuned by echo-sim
export const SKILL_POOL = ['runeforge', 'frenzy', 'rupture', 'echoCall']; // default loadout order; Blink stays on its own button

// Base names by slot for item level 1-9, 10-19, 20+.
export const ITEM_NAMES = {
  weapon: ['Squire Blade', 'Runesteel Blade', 'Emberbrand Blade'], helmet: ['Leather Cap', 'Warden Helm', 'Ember Helm'],
  chest: ['Padded Vest', 'Warden Mail', 'Ember Plate'], gloves: ['Cloth Wraps', 'Warden Gauntlets', 'Ember Gauntlets'],
  boots: ['Walking Boots', 'Warden Greaves', 'Ember Greaves'], necklace: ['Bone Pendant', 'Rune Pendant', 'Ember Amulet'],
  ring: ['Copper Ring', 'Rune Ring', 'Ember Signet'], charm: ['Lucky Stone', 'Rune Charm', 'Ember Sigil'],
};
