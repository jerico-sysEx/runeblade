// All tunable numbers in one place. Change balance here, not in the modules.

// Batch C3 (approved by Jerico 2026-12-09): low start crit (about 5 % / 150 % with all stats at 1), MATK, HIT and FLEE.
export const HERO = {
  baseAtk: 20, baseMatk: 20, baseCrit: 4.5, baseCritDmg: 148, baseFlee: 2, baseAps: 1.0, // attacks per second
  apsCap: 3.0, critCap: 100,
  baseHp: 100, hpPerLevel: 10,
  moveSpeed: 5.5,            // m/s
  attackRange: 2.6, attackArcDeg: 120,
  height: 2.47,              // model height incl. sword (for camera framing)
};

// Stat point multipliers (stats.js derive), the damage-reduction cap and the cooldown-reduction cap in percent.
// C3: 6 attributes, each with at most 2 effects. strSkill = % damage of physical skills (Runeforge echo strike, Phantom Blade,
// Killing Step, Rune Trail) per STR. intHeal = % heal power per INT. agiFlee / dexHit = percent points of FLEE / HIT per point.
export const STAT_RULES = { strAtk: 2, strSkill: 0.5, agiAps: 0.0075, agiFlee: 0.3, intMatk: 2, intHeal: 0.5, dexCritDmg: 2, dexHit: 0.3,
  lukCrit: 0.5, vitHp: 12, vitReduction: 0.2, reductionCap: 60, cdrCap: 30 };
export const STAT_KEYS = ['str', 'agi', 'int', 'dex', 'luk', 'vit']; // Stats panel order
export const STAT_INFO = {
  str: { label: 'STR', per: `+${STAT_RULES.strAtk} ATK, +${STAT_RULES.strSkill}% physical skill damage` },
  agi: { label: 'AGI', per: `+${STAT_RULES.agiAps * 100}% attack speed, +${STAT_RULES.agiFlee}% evasion` },
  int: { label: 'INT', per: `+${STAT_RULES.intMatk} MATK, +${STAT_RULES.intHeal}% heal power` },
  dex: { label: 'DEX', per: `+${STAT_RULES.dexCritDmg}% crit damage, +${STAT_RULES.dexHit}% accuracy` },
  luk: { label: 'LUK', per: `+${STAT_RULES.lukCrit}% crit chance` },
  vit: { label: 'VIT', per: `+${STAT_RULES.vitHp} max HP, +${STAT_RULES.vitReduction}% damage reduction` },
};
// HIT and FLEE (C3, percent points, no hidden ratings). Hero evades: FLEE - monster accuracy (accPerLevel per monster level above
// the hero, max accMax), capped at evadeCap (bosses evadeCapBoss). Hero misses: monster evasion (MONSTERS eva) + evaPerLevel per
// monster level above the hero - HIT, capped at missCap. Magic skills, damage over time and echo attacks never miss.
export const HIT_RULES = { evadeCap: 75, evadeCapBoss: 50, accPerLevel: 2, accMax: 20, evaPerLevel: 2, missCap: 50 };
export const STAT_START = 1, STAT_MAX = 99, POINTS_PER_LEVEL = 5, MAX_LEVEL = 40;

// XP needed to go from level L to L+1
export const xpToNext = L => Math.round(40 * Math.pow(L, 1.55));

export const PASSIVES = {
  keenEdge: { critChance: 5, critDmg: 25, stage: 1 },  // C3-1: from Rune Awakening (awakening stage 1)
  bloodrush: { apsPerStack: 0.04, maxStacks: 10, duration: 4 },
  runeHarvest: { runesPerCrit: 1, hitsPerRune: 4, maxRunes: 5 }, // C3-2: also +1 Rune per 4 landed swings that do not crit
  crimsonEdge: { healPctOnCrit: 2, healPctOnHit: 1 },             // C3-12: a landed normal hit that does not crit heals 1 % max HP
};

export const SKILLS = {
  runeforge: { name: 'Runeforge', runes: 2, cd: 20, duration: 10, atkBonus: 0.40, echoPct: 0.50 },
  frenzy:    { name: 'Frenzy Sigil', runes: 3, cd: 30, duration: 8, critChance: 30, critDmg: 50, aps: 0.50 },
  rupture:   { name: 'Rune Rupture', runesMin: 1, cd: 6, perRune: 0.90, range: 3.2, arcDeg: 140 }, // C3-4: MATK, 0.9 per Rune (was ATK, 0.6)
  blink:     { name: 'Blink Step', cd: 5, distance: 6, invuln: 0.35 },
  echoCall:  { name: 'Echo Call', cd: 3 },   // Batch C1: call / recall the active echoes (no Rune cost)
  // Batch C2 (approved by Jerico 2026-12-09): Guardian heal. Heal over time in % of max HP (heal power applies) + a barrier (the larger barrier wins, no stacking).
  runeMend:  { name: 'Rune Mend', runes: 2, cd: 25, healPct: 30, duration: 6, barrierPct: 10, barrierSec: 6, autoHpPct: 40 },
};

// Numbers that upgrades change (rules.js, stats.js, combat.js, hero.js). The texts in UPGRADES below must match.
export const UPGRADE_VALUES = {
  twinEchoPct: 0.75, longForgeSec: 4, sparkEchoCrit: 25, phantomEvery: 5, phantomMult: 1.5,
  wideSigilSec: 3, swiftSigilSec: 6, wardPct: 0.10, wardSec: 4, crimsonPeakCritDmg: 80, echoSigilCrits: 3, hungrySigilHeal: 1,
  quickRuptureSec: 2, deepRunesPerRune: 1.2, runeRefundRunes: 2, glyphPct: 0.2,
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
    30: [{ id: 'deepRunes', name: 'Deep Runes', text: '+90% per Rune becomes +120%.' },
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

// Monster types. hp/atk are per-level formulas in monsters.js using these factors. eva = evasion in % (C3, HIT_RULES).
export const MONSTERS = {
  puffcap:      { name: 'Puffcap', area: 'meadow', levels: [1, 4], hp: 1.0, atk: 1.0, speed: 2.6, aggro: 7, kind: 'melee', eva: 0 },
  burrbit:      { name: 'Burrbit', area: 'meadow', levels: [4, 8], hp: 1.2, atk: 1.2, speed: 3.4, aggro: 8, kind: 'melee', eva: 5 },
  mossback:     { name: 'Mossback', area: 'meadow', levels: [10, 10], hp: 14, atk: 2.2, speed: 2.2, aggro: 10, kind: 'boss', respawn: 120, eva: 3 },
  barkling:     { name: 'Barkling', area: 'forest', levels: [10, 14], hp: 1.3, atk: 1.1, speed: 2.8, aggro: 8, kind: 'melee', eva: 2 },
  gloomwisp:    { name: 'Gloomwisp', area: 'forest', levels: [14, 18], hp: 0.9, atk: 1.3, speed: 3.0, aggro: 11, kind: 'ranged', eva: 8 },
  elderBarkling:{ name: 'Elder Barkling', area: 'forest', levels: [20, 20], hp: 16, atk: 2.4, speed: 2.4, aggro: 11, kind: 'boss', respawn: 120, eva: 3 },
  graveThrall:  { name: 'Grave Thrall', area: 'ruins', levels: [20, 23], hp: 1.2, atk: 1.1, speed: 3.0, aggro: 9, kind: 'melee', eva: 3 },
  hexCaller:    { name: 'Hex Caller', area: 'ruins', levels: [24, 27], hp: 1.0, atk: 1.4, speed: 2.6, aggro: 12, kind: 'ranged', eva: 5 },
  boneGuard:    { name: 'Bone Guard', area: 'ruins', levels: [26, 29], hp: 1.6, atk: 1.3, speed: 2.8, aggro: 9, kind: 'melee', eva: 0 },
  graveKnight:  { name: 'Grave Knight', area: 'ruins', levels: [30, 30], hp: 18, atk: 2.6, speed: 2.6, aggro: 12, kind: 'boss', respawn: 120, eva: 3 },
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
// C3 (approved by Jerico 2026-12-09): range = the stat rolls in CRIT_RANGES (by rarity, x item level factor) instead of main / sub x rarity f.
export const AFFIXES = {
  atkFlat:      { label: 'Attack', unit: '', int: true, main: 17, sub: 10 },
  atkPct:       { label: 'Attack', unit: '%', main: null, sub: 3.5 },
  matkFlat:     { label: 'Magic attack', unit: '', int: true, main: 17, sub: 10 }, // C3: MATK; main stat of a rune focus weapon
  magic:        { label: 'Magic power', unit: '%', main: 15, sub: 5 },  // C3: x MATK (Rupture, Cleaving, Burning Glyph). Applied once, in derive.
  dmgReduction: { label: 'Defense', unit: '%', main: 3.5, sub: 1.5 },     // shown as Defense, works as damage reduction
  maxHp:        { label: 'Max HP', unit: '', int: true, main: 60, sub: 25 },
  aps:          { label: 'Attack speed', unit: '%', main: 5, sub: 2.5 },
  moveSpeed:    { label: 'Move speed', unit: '%', main: 8, sub: 4 },
  critChance:   { label: 'Crit chance', unit: '%', range: true },
  critDmg:      { label: 'Crit damage', unit: '%', range: true },
  lifesteal:    { label: 'Lifesteal', unit: '%', main: null, sub: 1.2 },
  healPower:    { label: 'Heal power', unit: '%', main: null, sub: 10 },
  echoPower:    { label: 'Echo power', unit: '%', main: null, sub: 10 },  // Batch C1: +% echo damage and echo max HP
  hit:          { label: 'Accuracy', unit: '%', main: null, sub: 8 },     // C3: HIT
  flee:         { label: 'Evasion', unit: '%', main: null, sub: 5 },      // C3: FLEE
  cdr:          { label: 'Cooldown reduction', unit: '%', main: null, sub: 6 }, // C3: all skills except Blink and Echo Call, cap STAT_RULES.cdrCap
  str:          { label: 'STR', unit: '', int: true, main: null, sub: 8 },  // C3: attribute points from gear
  agi:          { label: 'AGI', unit: '', int: true, main: null, sub: 8 },
  int:          { label: 'INT', unit: '', int: true, main: null, sub: 8 },
  dex:          { label: 'DEX', unit: '', int: true, main: null, sub: 8 },
  luk:          { label: 'LUK', unit: '', int: true, main: null, sub: 8 },
  vit:          { label: 'VIT', unit: '', int: true, main: null, sub: 8 },
};
// Crit rolls at ITEM_RULES.refLevel by rarity [low, high] (x item level factor). A secondary stat rolls the whole range; the main stat
// of the Ring (crit chance) and the Charm (crit damage) rolls the top half. Common items have no secondary stats.
export const CRIT_RANGES = {
  critChance: { common: [0, 1], uncommon: [1, 3], rare: [3, 6], epic: [6, 10], legendary: [10, 15], mythic: [15, 20] },
  critDmg:    { common: [0, 3], uncommon: [3, 8], rare: [8, 15], epic: [15, 25], legendary: [25, 40], mythic: [40, 60] },
};
// Slot order = Bag panel order. main = primary affix key. alt = a second main stat that rolls with chance altChance (C3: rune focus weapon).
// pref = preferred secondary stats (weight ITEM_RULES.prefWeight, every other stat weight 1; no stat is locked out of a slot).
export const SLOTS = {
  weapon:   { name: 'Weapon', main: 'atkFlat', alt: 'matkFlat', altChance: 0.25, pref: ['critChance', 'critDmg', 'hit', 'atkPct', 'magic', 'str', 'int'] },
  helmet:   { name: 'Helmet', main: 'dmgReduction', pref: ['int', 'vit', 'cdr'] },
  chest:    { name: 'Chest Armor', main: 'maxHp', pref: ['vit', 'dmgReduction', 'healPower'] },
  gloves:   { name: 'Gloves', main: 'aps', pref: ['str', 'dex', 'hit', 'critDmg'] },
  boots:    { name: 'Boots', main: 'moveSpeed', pref: ['agi', 'vit', 'flee'] },
  necklace: { name: 'Necklace', main: 'magic', pref: ['critChance', 'critDmg', 'matkFlat', 'flee'] },
  ring:     { name: 'Ring', main: 'critChance', pref: ['critDmg', 'atkFlat', 'hit', 'luk'] },
  charm:    { name: 'Charm', main: 'critDmg', pref: ['echoPower', 'healPower', 'cdr'] },
};
// w = drop weight on normal kills (casual review 2026-12-09: 30/27/25/12/6), f = value factor, subs = number of secondary stats, salvage = Rune Shards (x item level factor).
export const RARITIES = {
  common:    { name: 'Common', color: '#c9d1db', w: 30, f: 0.55, subs: 0, salvage: 1 },
  uncommon:  { name: 'Uncommon', color: '#5be08a', w: 27, f: 0.7, subs: 1, salvage: 3 },
  rare:      { name: 'Rare', color: '#4aa8ff', w: 25, f: 0.85, subs: 2, salvage: 8 },
  epic:      { name: 'Epic', color: '#b67bff', w: 12, f: 1.0, subs: 3, salvage: 20 },
  legendary: { name: 'Legendary', color: '#ff9a2e', w: 6, f: 1.15, subs: 4, salvage: 45 },  // C3: 4 secondary stats (was 3)
  mythic:    { name: 'Mythic', color: '#ff4d5e', w: 0, f: 1.3, subs: 5, salvage: 100 }, // Batch C2: endgame tier, never from normal kills (w 0): see MYTHIC
};
export const ITEM_RULES = {
  refLevel: 30,            // item level where values = the AFFIXES table (the highest monster level now)
  minLevelF: 0.25,         // level factor = minLevelF + (1 - minLevelF) * ilvl / refLevel
  maxIlvl: 40, rollMin: 0.5, // value = table x level factor x rarity f x roll (rollMin..1). C3: 0.5 (was 0.7) for a wider quality spread
  prefWeight: 3,           // C3: weight of a slot's preferred secondary stats (SLOTS pref); other stats weight 1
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
// Area uniques: fixed stats, rebuilt from this table on load. passive = UNIQUE_PASSIVES key (Batch C2).
export const UNIQUES = {
  mossheart:   { name: 'Mossheart Plate', slot: 'chest', ilvl: 10, passive: 'mossguard', main: 38, subs: { healPower: 7, dmgReduction: 1, lifesteal: 0.7 } },
  barkwhisper: { name: 'Barkwhisper Pendant', slot: 'necklace', ilvl: 20, passive: 'whisperingRunes', main: 15, subs: { critChance: 11, healPower: 10, moveSpeed: 4 } }, // C3: crit at the top of the new Legendary range (was 2)
  gravebrand:  { name: 'Gravebrand', slot: 'weapon', ilvl: 30, passive: 'graveHunger', main: 20, subs: { critDmg: 40, lifesteal: 1.6, atkPct: 4.5 } },     // C3: was 8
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
export const SKILL_POOL = ['runeforge', 'frenzy', 'rupture', 'echoCall', 'runeMend']; // Batch C2: 5 skills, the loadout holds 4 of them; Blink stays on its own button
export const LOADOUT_SIZE = 4;
export const DEFAULT_LOADOUT = SKILL_POOL.slice(0, LOADOUT_SIZE); // C1 order; Rune Mend starts outside the loadout
export const SKILL_STAGE = { echoCall: 1, runeMend: 2 }; // awakening stage that opens a skill (others: from the start). Rune Mend: Soul Awakening (D1)

// ---------------------------------------------------------------- Batch C2 (approved by Jerico 2026-12-09)
// Unique passives: only while the unique is equipped. Barriers use the hero shield: the larger barrier wins (no stacking).
export const UNIQUE_PASSIVES = {
  mossguard:       { name: 'Mossguard', text: 'A hit that leaves you below 40% HP gives a barrier of 15% max HP for 6 s. Once every 30 s.', hpPct: 40, barrierPct: 15, sec: 6, cd: 30 },
  whisperingRunes: { name: 'Whispering Runes', text: 'Each Rune spent on a skill heals 2% max HP.', healPct: 2 },
  graveHunger:     { name: 'Grave Hunger', text: 'Each kill gives +3% Attack for 8 s, up to 5 stacks. A new kill refreshes the time.', atkPct: 3, sec: 8, max: 5 },
};
// Rune Shard Enhancement: per equipment slot (D3), never fails (D4). Level N adds N x perLevel to the main stat of the item in the slot.
// cost(n) = Rune Shards for the step from n - 1 to n (one step, not the total).
// C3 milestones: at +5 / +10 / +15 the secondary stats of the item in the slot x milestones[n]; at +15 also the slot mastery (added
// while the slot holds an item; percent points, atkPct and aps as in AFFIXES). Approved by Jerico 2026-12-09 (C3-15: accepted as simulated).
export const ENHANCE = { max: 15, perLevel: 0.04, cost: n => 10 + 5 * n * n, milestones: { 5: 1.04, 10: 1.08, 15: 1.12 },
  mastery: { weapon: { atkPct: 2, magic: 2 }, helmet: { dmgReduction: 4 }, chest: { hpPct: 8 }, gloves: { aps: 2 }, boots: { flee: 3 }, necklace: { magic: 2 }, ring: { critChance: 1 }, charm: { critDmg: 6 } } };
// Mythic drops (D5): only from this boss, only at this awakening stage or higher. One of its boss items becomes Mythic with chance
// base + pityStep x (kills without a Mythic); after a Mythic the count starts again. Slot: a slot with no Mythic in the bag or equipment first.
// later (D8, Jerico 2026-12-09: first Mythic 30-60 min, full set 10-15 h): once the hero owns a Mythic, the chance is later.base + later.pityStep x kills
// without one, and the later.sureAt-th kill without one always gives it.
export const MYTHIC = { boss: 'graveKnight', stage: 4, base: 0.02, pityStep: 0.01, later: { base: 0.02, pityStep: 0, sureAt: 50 }, missingSlotFirst: true };

// Base names by slot for item level 1-9, 10-19, 20+.
export const ITEM_NAMES = {
  weapon: ['Squire Blade', 'Runesteel Blade', 'Emberbrand Blade'], focus: ['Etched Focus Blade', 'Runecaller Blade', 'Emberglyph Blade'], helmet: ['Leather Cap', 'Warden Helm', 'Ember Helm'],
  chest: ['Padded Vest', 'Warden Mail', 'Ember Plate'], gloves: ['Cloth Wraps', 'Warden Gauntlets', 'Ember Gauntlets'],
  boots: ['Walking Boots', 'Warden Greaves', 'Ember Greaves'], necklace: ['Bone Pendant', 'Rune Pendant', 'Ember Amulet'],
  ring: ['Copper Ring', 'Rune Ring', 'Ember Signet'], charm: ['Lucky Stone', 'Rune Charm', 'Ember Sigil'],
};
