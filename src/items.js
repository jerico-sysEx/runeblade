// Equipment: item rolls, drops, uniques, gear stat mods, save validation, names and lines.
// Pure (no DOM, no three.js) so node can test it. All numbers are in config.js (AFFIXES, SLOTS, RARITIES, ITEM_RULES, LOOT_TABLES, UNIQUES).
// Item: { id, slot, rarity, ilvl, main: { k, v }, subs: [{ k, v }], unique: null | UNIQUES key, locked, isNew }
import { AFFIXES, SLOTS, RARITIES, ITEM_RULES as IR, LOOT_TABLES, UNIQUES, ITEM_NAMES } from './config.js';

export const SLOT_KEYS = Object.keys(SLOTS);
export const RARITY_KEYS = Object.keys(RARITIES); // order = rank (low to high)
const isActive = r => Object.hasOwn(RARITIES, r) && RARITIES[r].active !== false;
const affixOn = k => Object.hasOwn(AFFIXES, k) && AFFIXES[k].active !== false;
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const levelF = ilvl => IR.minLevelF + (1 - IR.minLevelF) * ilvl / IR.refLevel;
const round = (k, v) => (AFFIXES[k].int ? Math.max(1, Math.round(v)) : Math.max(0.1, Math.round(v * 10) / 10));

// Highest value a stat can roll in this role ('main' | 'sub') for this item level and rarity.
export function maxValue(k, role, ilvl, rarity) {
  const b = AFFIXES[k]?.[role];
  return b == null ? 0 : round(k, b * levelF(ilvl) * RARITIES[rarity].f);
}
function rollValue(rng, k, role, ilvl, rarity) {
  return round(k, AFFIXES[k][role] * levelF(ilvl) * RARITIES[rarity].f * (IR.rollMin + (1 - IR.rollMin) * rng()));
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
  rarity ||= pick(rng, RARITY_KEYS.filter(isActive).map(r => [r, RARITIES[r].w]));
  const mk = SLOTS[slot].main;
  const pool = Object.keys(AFFIXES).filter(k => k !== mk && affixOn(k) && AFFIXES[k].sub != null), subs = [];
  for (let i = 0; i < RARITIES[rarity].subs && pool.length; i++) {
    const k = pool.splice(Math.floor(rng() * pool.length), 1)[0];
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
export function gearMods(equip) {
  const s = {};
  for (const it of Object.values(equip || {})) if (it) for (const a of [it.main, ...it.subs]) if (affixOn(a.k)) s[a.k] = (s[a.k] || 0) + a.v;
  const p = k => Math.round((s[k] || 0) * 10) / 10;
  return {
    atkFlat: s.atkFlat || 0, atkPct: p('atkPct') / 100, aps: p('aps') / 100, critChance: p('critChance'), critDmg: p('critDmg'),
    maxHp: s.maxHp || 0, dmgReduction: p('dmgReduction'), magic: p('magic'), healPower: p('healPower'),
    moveSpeed: Math.min(IR.caps.moveSpeed, p('moveSpeed')), lifesteal: Math.min(IR.caps.lifesteal, p('lifesteal')),
    echoPower: p('echoPower'), // Batch C1: read by echoes.js (derive ignores it)
  };
}

// Clean copy of a saved item, or null if it cannot be used. Values above the roll range are clamped.
export function validateItem(o) {
  if (!isObj(o) || typeof o.id !== 'string' || !/^[a-z0-9]{1,16}$/i.test(o.id)) return null;
  const flags = { locked: o.locked === true, isNew: o.isNew === true };
  if (o.unique != null) return Object.hasOwn(UNIQUES, o.unique) ? { ...makeUnique(o.unique, o.id), ...flags } : null;
  if (!Object.hasOwn(SLOTS, o.slot) || !isActive(o.rarity) || !Number.isFinite(o.ilvl)) return null;
  const ilvl = clamp(Math.floor(o.ilvl), 1, IR.maxIlvl), mk = SLOTS[o.slot].main;
  if (!isObj(o.main) || o.main.k !== mk || !Number.isFinite(o.main.v)) return null;
  const fix = (k, role, v) => round(k, Math.min(maxValue(k, role, ilvl, o.rarity), v));
  const subs = [], seen = new Set([mk]);
  if (Array.isArray(o.subs)) for (const a of o.subs) {
    if (subs.length >= RARITIES[o.rarity].subs) break;
    if (!isObj(a) || !affixOn(a.k) || AFFIXES[a.k].sub == null || seen.has(a.k) || !Number.isFinite(a.v)) continue;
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
export const salvageValue = it => (it.unique ? IR.uniqueSalvage : Math.round(RARITIES[it.rarity].salvage * (1 + it.ilvl / IR.salvageLevelF)));
export const itemName = it => (it.unique ? UNIQUES[it.unique].name : ITEM_NAMES[it.slot][it.ilvl < 10 ? 0 : it.ilvl < 20 ? 1 : 2]);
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
