// Equipment: item rolls, drops, uniques, gear stat mods, save validation, names and lines.
// Pure (no DOM, no three.js) so node can test it. All numbers are in config.js (AFFIXES, SLOTS, RARITIES, ITEM_RULES, LOOT_TABLES, UNIQUES).
// Item: { id, slot, rarity, ilvl, main: { k, v }, subs: [{ k, v }], unique: null | UNIQUES key, locked, isNew }
import { AFFIXES, CRIT_RANGES, SLOTS, RARITIES, ITEM_RULES as IR, LOOT_TABLES, UNIQUES, ITEM_NAMES, ENHANCE, MYTHIC, UNIQUE_PASSIVES, STAT_KEYS } from './config.js';

export const SLOT_KEYS = Object.keys(SLOTS);
export const RARITY_KEYS = Object.keys(RARITIES); // order = rank (low to high)
const isActive = r => Object.hasOwn(RARITIES, r) && RARITIES[r].active !== false;
const affixOn = k => Object.hasOwn(AFFIXES, k) && AFFIXES[k].active !== false;
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const levelF = ilvl => IR.minLevelF + (1 - IR.minLevelF) * ilvl / IR.refLevel;
const round = (k, v) => (AFFIXES[k].int ? Math.max(1, Math.round(v)) : Math.max(0.1, Math.round(v * 10) / 10));

// C3: a stat can roll in a role ('main' | 'sub') when it has a table value there, or a crit range (CRIT_RANGES).
export const canRoll = (k, role) => Object.hasOwn(AFFIXES, k) && (!!AFFIXES[k].range || AFFIXES[k][role] != null);
// Value before rounding at roll quality q (0 = lowest roll, 1 = best roll). Crit: lo..hi of the rarity range (main: the top half) x level factor.
// Other stats: table x level factor x rarity f x (rollMin..1).
function rawValue(k, role, ilvl, rarity, q) {
  if (AFFIXES[k].range) { const [lo, hi] = CRIT_RANGES[k][rarity], l = role === 'main' ? (lo + hi) / 2 : lo; return (l + (hi - l) * q) * levelF(ilvl); }
  return AFFIXES[k][role] * levelF(ilvl) * RARITIES[rarity].f * (IR.rollMin + (1 - IR.rollMin) * q);
}
// Highest value a stat can roll in this role ('main' | 'sub') for this item level and rarity.
export function maxValue(k, role, ilvl, rarity) {
  return canRoll(k, role) ? round(k, rawValue(k, role, ilvl, rarity, 1)) : 0;
}
export const minValue = (k, role, ilvl, rarity) => (canRoll(k, role) ? round(k, rawValue(k, role, ilvl, rarity, 0)) : 0);
function rollValue(rng, k, role, ilvl, rarity) { return round(k, rawValue(k, role, ilvl, rarity, rng())); }
// Roll quality 0..1 of a value (shown on the item card). Uniques have fixed values: null.
export function rollQuality(it, a) {
  if (!it || it.unique || !a) return null;
  const role = a === it.main ? 'main' : 'sub'; if (!canRoll(a.k, role)) return null;
  const lo = rawValue(a.k, role, it.ilvl, it.rarity, 0), hi = rawValue(a.k, role, it.ilvl, it.rarity, 1);
  return hi > lo ? clamp((a.v - lo) / (hi - lo), 0, 1) : 1;
}
// Main stat keys a slot can have (C3: the weapon also has the rune focus variant, Magic attack).
export const mainKeys = slot => [SLOTS[slot].main, ...(SLOTS[slot].alt ? [SLOTS[slot].alt] : [])];
// Secondary stat pool of a slot without `skip` (keys): [[key, weight]]; preferred stats weigh ITEM_RULES.prefWeight, all others 1.
function subPool(slot, skip) {
  return Object.keys(AFFIXES).filter(k => !skip.includes(k) && affixOn(k) && canRoll(k, 'sub')).map(k => [k, SLOTS[slot].pref?.includes(k) ? IR.prefWeight : 1]);
}
function pick(rng, weights) { // [[key, weight]]
  let tot = 0; for (const [, w] of weights) tot += w;
  let x = rng() * tot;
  for (const [k, w] of weights) if ((x -= w) < 0) return k;
  return weights[weights.length - 1][0];
}

// Loot table of a monster type, with the defaults filled in.
export function lootTable(type) {
  const d = LOOT_TABLES.default, t = (Object.hasOwn(LOOT_TABLES, type) && LOOT_TABLES[type]) || {};
  return { ...d, ...t, slots: { ...d.slots, ...t.slots } };
}

// A random item. slot / rarity are random when not given.
export function rollItem(rng, { ilvl, slot, rarity, id }) {
  ilvl = clamp(Math.floor(ilvl) || 1, 1, IR.maxIlvl);
  slot ||= pick(rng, SLOT_KEYS.map(s => [s, 1]));
  rarity ||= pick(rng, RARITY_KEYS.filter(r => isActive(r) && RARITIES[r].w > 0).map(r => [r, RARITIES[r].w])); // weight 0 (Mythic) never, also not by rounding
  const s = SLOTS[slot], mk = s.alt && rng() < s.altChance ? s.alt : s.main;
  const pool = subPool(slot, [mk]), subs = [];
  for (let i = 0; i < RARITIES[rarity].subs && pool.length; i++) {
    const k = pick(rng, pool); pool.splice(pool.findIndex(([q]) => q === k), 1); // no stat twice on one item
    subs.push({ k, v: rollValue(rng, k, 'sub', ilvl, rarity) });
  }
  return { id, slot, rarity, ilvl, main: { k: mk, v: rollValue(rng, mk, 'main', ilvl, rarity) }, subs, unique: null, locked: false, isNew: true };
}

// A unique, always built from the UNIQUES table (so a save cannot change its stats).
export function makeUnique(key, id) {
  const u = UNIQUES[key];
  return { id, slot: u.slot, rarity: 'legendary', ilvl: u.ilvl, main: { k: SLOTS[u.slot].main, v: u.main },
    subs: Object.entries(u.subs).map(([k, v]) => ({ k, v })), unique: key, locked: false, isNew: true };
}

// Drops for one kill: t.items rolls of t.chance each. given = unique keys already dropped once (first kill always gives the unique).
// minChance: test drivers force drops. Returns { items, unique: key | null }.
export function rollDrops(rng, type, level, { given = [], makeId, minChance = 0 } = {}) {
  const t = lootTable(type), items = [];
  for (let n = 0; n < (t.items ?? 1); n++) if (rng() < Math.max(t.chance, minChance)) {
    const slot = pick(rng, SLOT_KEYS.map(s => [s, t.slots[s] ?? 1]));
    const rarity = t.rarity ? pick(rng, Object.entries(t.rarity).filter(([r]) => isActive(r))) : undefined;
    items.push(rollItem(rng, { ilvl: level, slot, rarity, id: makeId() }));
  }
  let unique = null;
  if (t.unique && Object.hasOwn(UNIQUES, t.unique) && (!given.includes(t.unique) || rng() < t.uniqueChance)) {
    items.push(makeUnique(t.unique, makeId())); unique = t.unique;
  }
  return { items, unique };
}

// Sum of the equipped items as stats.derive mods. equip: { slot: item | null }.
// enhance (Batch C2): { slot: level } -> the main stat of the item in that slot x (1 + level x ENHANCE.perLevel). Gear caps apply after it.
// C3: the secondary stats of the slot x milestoneMult(level) (+5 / +10 / +15), and at +15 the slot mastery (while the slot holds an item).
export function gearMods(equip, enhance) {
  const s = {}, add = (k, v) => { s[k] = (s[k] || 0) + v; };
  for (const [sl, it] of Object.entries(equip || {})) if (it) {
    const n = enhance?.[sl], f = enhanceMult(n), ms = milestoneMult(n);
    for (const a of [it.main, ...it.subs]) if (affixOn(a.k)) add(a.k, a === it.main ? a.v * f : a.v * ms);
    if (enhLevel(n) >= ENHANCE.max) for (const [k, v] of Object.entries(ENHANCE.mastery[sl] || {})) add(k, v);
  }
  const p = k => Math.round((s[k] || 0) * 10) / 10, i = k => Math.round(s[k] || 0);
  return {
    atkFlat: i('atkFlat'), atkPct: p('atkPct') / 100, matkFlat: i('matkFlat'), magic: p('magic'), aps: p('aps') / 100, critChance: p('critChance'), critDmg: p('critDmg'),
    maxHp: i('maxHp'), hpPct: p('hpPct'), dmgReduction: p('dmgReduction'), healPower: p('healPower'),
    moveSpeed: Math.min(IR.caps.moveSpeed, p('moveSpeed')), lifesteal: Math.min(IR.caps.lifesteal, p('lifesteal')),
    echoPower: p('echoPower'), // Batch C1: read by echoes.js
    hit: p('hit'), flee: p('flee'), cdr: p('cdr'), ...Object.fromEntries(STAT_KEYS.map(k => [k, i(k)])), // C3
  };
}

// Clean copy of a saved item, or null if it cannot be used. Values above the roll range are clamped.
export function validateItem(o) {
  if (!isObj(o) || typeof o.id !== 'string' || !/^[a-z0-9]{1,16}$/i.test(o.id)) return null;
  const flags = { locked: o.locked === true, isNew: o.isNew === true };
  if (o.unique != null) return Object.hasOwn(UNIQUES, o.unique) ? { ...makeUnique(o.unique, o.id), ...flags } : null;
  if (!Object.hasOwn(SLOTS, o.slot) || !isActive(o.rarity) || !Number.isFinite(o.ilvl)) return null;
  const ilvl = clamp(Math.floor(o.ilvl), 1, IR.maxIlvl);
  if (!isObj(o.main) || !mainKeys(o.slot).includes(o.main.k) || !Number.isFinite(o.main.v)) return null;
  const mk = o.main.k;
  const fix = (k, role, v) => round(k, Math.min(maxValue(k, role, ilvl, o.rarity), v));
  const subs = [], seen = new Set([mk]);
  if (Array.isArray(o.subs)) for (const a of o.subs) {
    if (subs.length >= RARITIES[o.rarity].subs) break;
    if (!isObj(a) || !affixOn(a.k) || !canRoll(a.k, 'sub') || seen.has(a.k) || !Number.isFinite(a.v)) continue;
    seen.add(a.k); subs.push({ k: a.k, v: fix(a.k, 'sub', a.v) });
  }
  return { id: o.id, slot: o.slot, rarity: o.rarity, ilvl, main: { k: mk, v: fix(mk, 'main', o.main.v) }, subs, unique: null, ...flags };
}

// Legendary (and above), unique and locked items: never salvaged automatically (ground limit, auto-salvage).
export const isProtected = it => !!it && (!!it.unique || it.locked === true || RARITY_KEYS.indexOf(it.rarity) >= RARITY_KEYS.indexOf('legendary'));
// Ground limit rule for a new drop (loot.js). ground = the items shown on the ground, in order.
// Common-Epic: at most `max` on the ground; above it the lowest one goes (the new item if it is the lowest).
// Protected: never salvaged. With `shown` items on the ground it takes the place of the lowest unprotected item, or waits.
// Returns { remove: index of a shown item to salvage or -1, salvageNew, wait }.
export function groundPlace(ground, item, max = IR.groundMax, shown = IR.groundShown) {
  let lo = -1, loose = 0;
  ground.forEach((g, i) => { if (!isProtected(g)) { loose++; if (lo < 0 || score(g) < score(ground[lo])) lo = i; } });
  const keep = { remove: -1, salvageNew: false, wait: false };
  if (!isProtected(item)) {
    if (loose < max && ground.length < shown) return keep;
    return lo < 0 || score(ground[lo]) > score(item) ? { ...keep, salvageNew: true } : { ...keep, remove: lo };
  }
  if (ground.length < shown) return keep;
  return lo < 0 ? { ...keep, wait: true } : { ...keep, remove: lo };
}
// ---- Rune Shard Enhancement (Batch C2): per equipment slot, +0..+ENHANCE.max, never fails ----
const enhLevel = n => clamp(Math.floor(+n || 0), 0, ENHANCE.max);
export const enhanceMult = n => 1 + enhLevel(n) * ENHANCE.perLevel;
// C3: factor on the secondary stats of a slot at level n (the highest milestone reached; 1 below the first).
export function milestoneMult(n) { let f = 1; const L = enhLevel(n); for (const [lv, m] of Object.entries(ENHANCE.milestones)) if (L >= +lv) f = m; return f; }
// C3: the next milestone above level n: { level, mult, mastery } or null.
export function nextMilestone(n) {
  const L = enhLevel(n), lv = Object.keys(ENHANCE.milestones).map(Number).sort((a, b) => a - b).find(x => x > L);
  return lv ? { level: lv, mult: ENHANCE.milestones[lv], mastery: lv >= ENHANCE.max } : null;
}
// Rune Shards for ONE step to level n (n = 1..max). 0 outside the range.
export const enhanceCost = n => (n >= 1 && n <= ENHANCE.max ? ENHANCE.cost(n) : 0);
// Total Rune Shards from level a to level b (sum of the steps).
export function enhanceTotal(a, b) { let t = 0; for (let n = enhLevel(a) + 1; n <= enhLevel(b); n++) t += enhanceCost(n); return t; }
// Main stat value of an item at a slot level (shown in the Bag; the same math as gearMods).
export const enhancedMain = (it, n) => round(it.main.k, it.main.v * enhanceMult(n));

// ---- Mythic (Batch C2) ----
// Chance that a boss kill gives a Mythic (bad-luck protection). pity = kills without one, owned = number of slots that hold a Mythic.
// No Mythic yet: base + pityStep x pity. Later Mythics (D8): later.base + later.pityStep x pity, and 1 on the later.sureAt-th kill without one.
export function mythicChance(pity, owned = 0) {
  const n = Math.max(0, Math.floor(+pity || 0)), r = owned > 0 ? MYTHIC.later : MYTHIC;
  if (owned > 0 && n + 1 >= r.sureAt) return 1;
  return Math.min(1, r.base + r.pityStep * n);
}
// Slot for a new Mythic: a slot with no Mythic yet (owned = slots that hold a Mythic in the bag or equipment) when MYTHIC.missingSlotFirst; else any slot.
export function mythicSlot(rng, owned = []) {
  const free = SLOT_KEYS.filter(s => !owned.includes(s)), pool = MYTHIC.missingSlotFirst && free.length ? free : SLOT_KEYS;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}
// One boss kill of MYTHIC.boss at MYTHIC.stage+: roll the Mythic chance. On a hit, the first non-unique item of the drop
// becomes a Mythic (same id, item level, slot from mythicSlot) and the count starts again; else the count goes up.
// Returns { items, pity, mythic: item | null }. items is a new array.
export function mythicDrop(rng, items, { pity = 0, owned = [], level }) {
  const i = items.findIndex(it => !it.unique);
  if (i < 0) return { items: [...items], pity, mythic: null };
  if (rng() >= mythicChance(pity, owned.length)) return { items: [...items], pity: pity + 1, mythic: null };
  const old = items[i], mythic = rollItem(rng, { ilvl: level ?? old.ilvl, slot: mythicSlot(rng, owned), rarity: 'mythic', id: old.id });
  const out = [...items]; out[i] = mythic;
  return { items: out, pity: 0, mythic };
}
// Unique passive of an item ({ id, name, text, ... }) or null.
export function passiveOf(it) {
  const k = it?.unique && UNIQUES[it.unique]?.passive;
  return k && Object.hasOwn(UNIQUE_PASSIVES, k) ? { id: k, ...UNIQUE_PASSIVES[k] } : null;
}

export const salvageValue = it => (it.unique ? IR.uniqueSalvage : Math.round(RARITIES[it.rarity].salvage * (1 + it.ilvl / IR.salvageLevelF)));
export const itemName = it => (it.unique ? UNIQUES[it.unique].name : ITEM_NAMES[it.main?.k === 'matkFlat' ? 'focus' : it.slot][it.ilvl < 10 ? 0 : it.ilvl < 20 ? 1 : 2]);
export const itemColor = it => (it.unique ? IR.uniqueColor : RARITIES[it.rarity].color);
export const rarityLabel = it => (it.unique ? 'Unique' : RARITIES[it.rarity].name);
export const affixText = a => `+${a.v}${AFFIXES[a.k].unit} ${AFFIXES[a.k].label}`;
const score = it => RARITY_KEYS.indexOf(it.rarity) + (it.unique ? 0.5 : 0);

// Sorted copy. mode: 'rarity' | 'slot' | 'level'.
export function sortItems(list, mode) {
  const si = it => SLOT_KEYS.indexOf(it.slot);
  const by = { rarity: (a, b) => score(b) - score(a) || si(a) - si(b) || b.ilvl - a.ilvl,
    slot: (a, b) => si(a) - si(b) || score(b) - score(a) || b.ilvl - a.ilvl,
    level: (a, b) => b.ilvl - a.ilvl || score(b) - score(a) || si(a) - si(b) }[mode];
  return by ? [...list].sort(by) : [...list];
}

// ---- Save v6 (Batch C3): item values from v5 and older ----
// C3-7 (approved by Jerico 2026-12-09): crit values keep their roll quality in the new CRIT_RANGES (q from the v5 rule: table x level
// factor x rarity f x 0.7..1), and never go down unless above the new top (Common Ring / Charm main, top Uncommon Charm main: the
// approved range is lower). Other stats keep their value (rollMin went down, so they are still inside the range). A Legendary or Mythic
// with one secondary stat less than the new count gets one new roll, seeded by the item id (the same item always gets the same stat).
const V5 = { rollMin: 0.7, crit: { critChance: { main: 3, sub: 1.8 }, critDmg: { main: 13, sub: 6 } } };
const seedOf = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const seeded = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
export function migrateItemV6(o) {
  if (!isObj(o) || o.unique != null || !Object.hasOwn(SLOTS, o.slot) || !isActive(o.rarity) || !Number.isFinite(o.ilvl) || !isObj(o.main)) return o;
  const ilvl = clamp(Math.floor(o.ilvl), 1, IR.maxIlvl), r = o.rarity;
  const fix = (a, role) => {
    if (!isObj(a) || !Object.hasOwn(V5.crit, a.k) || !Number.isFinite(a.v)) return a;
    const old = V5.crit[a.k][role] * levelF(ilvl) * RARITIES[r].f, q = clamp((a.v / old - V5.rollMin) / (1 - V5.rollMin), 0, 1);
    return { k: a.k, v: Math.min(maxValue(a.k, role, ilvl, r), Math.max(a.v, round(a.k, rawValue(a.k, role, ilvl, r, q)))) };
  };
  const subs = Array.isArray(o.subs) ? o.subs.map(a => fix(a, 'sub')) : [];
  if ((r === 'legendary' || r === 'mythic') && subs.length === RARITIES[r].subs - 1 && typeof o.id === 'string') {
    const rng = seeded(seedOf(o.id)), pool = subPool(o.slot, [o.main.k, ...subs.map(a => a?.k)]);
    if (pool.length) { const k = pick(rng, pool); subs.push({ k, v: rollValue(rng, k, 'sub', ilvl, r) }); }
  }
  return { ...o, main: fix(o.main, 'main'), subs };
}
