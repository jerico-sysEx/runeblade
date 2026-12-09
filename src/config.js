// All tunable numbers in one place. Change balance here, not in the modules.

export const HERO = {
  baseAtk: 20, baseCrit: 10, baseCritDmg: 150, baseAps: 1.0, // attacks per second
  apsCap: 3.0, critCap: 100,
  baseHp: 100, hpPerLevel: 10,
  moveSpeed: 5.5,            // m/s
  attackRange: 2.6, attackArcDeg: 120,
  height: 2.47,              // model height incl. sword (for camera framing)
};

export const STAT_INFO = {
  str: { label: 'STR', per: '+2 ATK' },
  agi: { label: 'AGI', per: '+1% attack speed' },
  luk: { label: 'LUK', per: '+0.5% crit chance' },
  dex: { label: 'DEX', per: '+2% crit damage' },
  vit: { label: 'VIT', per: '+12 max HP, +0.2% damage reduction' },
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
  mossback:     { name: 'Mossback', area: 'meadow', levels: [10, 10], hp: 14, atk: 2.2, speed: 2.2, aggro: 10, kind: 'boss', respawn: 300 },
  barkling:     { name: 'Barkling', area: 'forest', levels: [10, 14], hp: 1.3, atk: 1.1, speed: 2.8, aggro: 8, kind: 'melee' },
  gloomwisp:    { name: 'Gloomwisp', area: 'forest', levels: [14, 18], hp: 0.9, atk: 1.3, speed: 3.0, aggro: 11, kind: 'ranged' },
  elderBarkling:{ name: 'Elder Barkling', area: 'forest', levels: [20, 20], hp: 16, atk: 2.4, speed: 2.4, aggro: 11, kind: 'boss', respawn: 300 },
  graveThrall:  { name: 'Grave Thrall', area: 'ruins', levels: [20, 23], hp: 1.2, atk: 1.1, speed: 3.0, aggro: 9, kind: 'melee' },
  hexCaller:    { name: 'Hex Caller', area: 'ruins', levels: [24, 27], hp: 1.0, atk: 1.4, speed: 2.6, aggro: 12, kind: 'ranged' },
  boneGuard:    { name: 'Bone Guard', area: 'ruins', levels: [26, 29], hp: 1.6, atk: 1.3, speed: 2.8, aggro: 9, kind: 'melee' },
  graveKnight:  { name: 'Grave Knight', area: 'ruins', levels: [30, 30], hp: 18, atk: 2.6, speed: 2.6, aggro: 12, kind: 'boss', respawn: 300 },
};
export const monsterHp = (lvl, f) => Math.round((45 + 24 * lvl + 1.2 * lvl * lvl) * f);
export const monsterAtk = (lvl, f) => Math.round((5 + 2.4 * lvl) * f);
export const monsterXp = (lvl, boss) => Math.round((10 + 5 * lvl) * (boss ? 15 : 1));
export const MONSTER_RULES = { respawn: 15, activeRadius: 45, maxActive: 15, leash: 22, attackInterval: 1.6, telegraph: 0.5 };

export const CAMERA = { pitch: 45, heroShareFar: 0.15, heroShareNear: 0.40, defaultT: 0.5 };
