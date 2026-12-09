// Level, XP, stat points, skill choices and the save in localStorage.
// Save v3: versioned, validated on load, backup key, corrupt data kept aside, debounced writes, export/import.
// v3 (Batch B) adds equipment: bag, equip (8 slots), shards (Rune Shards), uniques (first-kill record), ground (dropped items), nextId.
// Downgrade guard: v3 has its own keys, so old code (v1, v2) can never write over the items. The old keys are read only:
// the first v3 boot migrates them, and progress that an old copy made later (another tab, a cached copy) is added back.
// A save from a newer version is never overwritten: this copy plays read only (p.readOnly) and shows a notice.
import { POINTS_PER_LEVEL, STAT_START, STAT_MAX, MAX_LEVEL, xpToNext, UPGRADES, UNIQUES, ITEM_RULES as IR } from './config.js';
import { derive, mergeMods } from './stats.js';
import { SLOT_KEYS, validateItem, gearMods, salvageValue, sortItems, isProtected } from './items.js';

const KEY = 'runeblade.save.v3';          // main save, v3 and later
const BAK = 'runeblade.save.v3.bak';      // last good save, written at each boot and before an import
const BAD = 'runeblade.save.corrupt';     // raw text of a main save that could not be read
const OLD = 'runeblade.save.v1', OLD_BAK = 'runeblade.save.bak'; // v1/v2 keys (data without `v` is v1): read, never written
const VERSION = 3, SAVE_DELAY_MS = 1000, MAX_SHARDS = 1e9, MAX_GROUND = 1000;
const STATS = ['str', 'agi', 'luk', 'dex', 'vit'];

const noEquip = () => Object.fromEntries(SLOT_KEYS.map(k => [k, null]));
export const freshSave = () => ({ v: VERSION, level: 1, xp: 0, alloc: Object.fromEntries(STATS.map(k => [k, STAT_START])), choices: {}, zoom: 0.5, pos: null, waystones: ['camp'],
  bag: [], equip: noEquip(), shards: 0, uniques: [], ground: [], nextId: 1, oldSeen: '' });
// Short fingerprint of the old key's text: a new value means old code wrote it after the last check.
const fingerprint = t => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + '.' + t.length.toString(36); };

const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const num = (v, d) => typeof v === 'number' ? (Number.isFinite(v) ? v : d) : typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : d;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const upgradeAt = (skill, tier, opt) => Object.hasOwn(UPGRADES, skill) && Object.hasOwn(UPGRADES[skill], tier) ? UPGRADES[skill][tier][opt] : undefined;

// v1 -> v2: same fields, adds `v`. v2 -> v3: equipment fields, filled with defaults by validateSave.
// Returns null for anything that is not a save object.
export function migrateSave(o) {
  if (!isObj(o)) return null;
  return num(o.v, 1) < VERSION ? { ...o, v: VERSION } : o;
}

// Items: valid and unique ids only. An equipped item in the wrong slot goes to the bag; a bag over the size goes to the ground.
function validateGear(o) {
  const seen = new Set(), item = x => { const it = validateItem(x); if (!it || seen.has(it.id)) return null; seen.add(it.id); return it; };
  const equip = noEquip(), bag = [], ground = [], extra = [];
  for (const sl of SLOT_KEYS) { const it = isObj(o.equip) ? item(o.equip[sl]) : null; if (it) (it.slot === sl ? (equip[sl] = it) : extra.push(it)); }
  if (Array.isArray(o.bag)) for (const x of o.bag) { const it = item(x); if (it) bag.push(it); }
  bag.push(...extra);
  for (const it of bag.splice(IR.bagSize)) ground.push({ item: it, x: null, z: null }); // x null = loot.js places it at the hero
  if (Array.isArray(o.ground)) for (const g of o.ground) {
    if (!isObj(g)) continue;
    const it = item(g.item), ok = Number.isFinite(g.x) && Number.isFinite(g.z);
    if (it) ground.push({ item: it, x: ok ? g.x : null, z: ok ? g.z : null });
  }
  const ids = [...seen].filter(id => /^i[0-9a-z]+$/.test(id)).map(id => parseInt(id.slice(1), 36));
  const nextId = Math.max(Math.floor(num(o.nextId, 1)) || 1, 1, ...ids.map(n => n + 1));
  const uniques = Array.isArray(o.uniques) ? [...new Set(o.uniques.filter(k => typeof k === 'string' && Object.hasOwn(UNIQUES, k)))] : [];
  // Ground size: every protected item is kept; Common-Epic items above IR.groundShown turn into Rune Shards (never dropped silently).
  // MAX_GROUND only stops an edited save: items above it also turn into shards.
  let loose = 0, gain = 0; const kept = [];
  for (const g of ground) {
    const prot = isProtected(g.item);
    if (kept.length < MAX_GROUND && (prot || loose < IR.groundShown)) { kept.push(g); if (!prot) loose++; } else gain += salvageValue(g.item);
  }
  return { bag, equip, shards: clamp(clamp(Math.floor(num(o.shards, 0)), 0, MAX_SHARDS) + gain, 0, MAX_SHARDS), uniques, ground: kept, nextId };
}

// Returns a clean save with every field type-checked and clamped. Never throws.
export function validateSave(o) {
  const f = freshSave(); if (!isObj(o)) return f;
  const level = clamp(Math.floor(num(o.level, 1)), 1, MAX_LEVEL);
  const xp = clamp(num(o.xp, 0), 0, xpToNext(level) - 1);
  const a = isObj(o.alloc) ? o.alloc : {}, alloc = {};
  for (const k of STATS) alloc[k] = clamp(Math.floor(num(a[k], STAT_START)), STAT_START, STAT_MAX);
  if (STATS.reduce((n, k) => n + alloc[k] - STAT_START, 0) > (level - 1) * POINTS_PER_LEVEL) for (const k of STATS) alloc[k] = STAT_START; // over-spent: refund
  const choices = {};
  if (isObj(o.choices)) for (const [key, opt] of Object.entries(o.choices)) {
    const [sk, tier] = key.split('.'), op = num(opt, -1);
    if ((op === 0 || op === 1) && +tier <= level && upgradeAt(sk, tier, op)) choices[key] = op;
  }
  const zoom = clamp(num(o.zoom, f.zoom), 0, 1);
  const pos = isObj(o.pos) && Number.isFinite(o.pos.x) && Number.isFinite(o.pos.z) ? { x: o.pos.x, z: o.pos.z } : null;
  const waystones = ['camp'];
  if (Array.isArray(o.waystones)) for (const w of o.waystones) if (typeof w === 'string' && w && !waystones.includes(w)) waystones.push(w);
  const oldSeen = typeof o.oldSeen === 'string' ? o.oldSeen.slice(0, 24) : '';
  return { v: VERSION, level, xp, alloc, choices, zoom, pos, waystones, ...validateGear(o), oldSeen };
}

const getRaw = k => { try { return localStorage.getItem(k); } catch { return null; } };
const store = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } }; // storage full or blocked
// { raw: null } = no data, { raw, data } = good, { raw, bad: true } = unreadable
function readKey(k) {
  const raw = getRaw(k); if (raw == null) return { raw: null };
  let o; try { o = JSON.parse(raw); } catch { return { raw, bad: true }; }
  const m = migrateSave(o); return m ? { raw, data: validateSave(m), from: num(o.v, 1) } : { raw, bad: true };
}

export function createProgress(game) {
  let s, loadedFrom = 'fresh', readOnly = false, oldAdded = 0;
  const main = readKey(KEY);
  if (main.bad) store(BAD, main.raw); // keep the unreadable text, never lose it
  for (const [k, from] of [[KEY, 'main'], [BAK, 'backup'], [OLD, 'old'], [OLD_BAK, 'old']]) {
    const r = k === KEY ? main : readKey(k);
    if (r.data) { s = r.data; loadedFrom = from; readOnly = r.from > VERSION; break; }
  }
  s ||= freshSave();
  if (main.bad) console.warn(`runeblade: save unreadable (kept in ${BAD}), loaded from ${loadedFrom}`);
  // Progress that old code made on the old key after the last check: take it when it is ahead (items stay as they are).
  const oldRaw = getRaw(OLD), seen = oldRaw == null ? '' : fingerprint(oldRaw);
  if (!readOnly && seen !== s.oldSeen) {
    const o = loadedFrom === 'old' ? null : readKey(OLD).data;
    if (o && (o.level > s.level || (o.level === s.level && o.xp > s.xp))) {
      oldAdded = o.level;
      Object.assign(s, { level: o.level, xp: o.xp, alloc: o.alloc, choices: o.choices, waystones: [...new Set([...s.waystones, ...o.waystones])] });
    }
    s.oldSeen = seen;
  }
  if (!readOnly) {
    if (loadedFrom === 'old' || oldAdded) store(KEY, JSON.stringify(s));
    if (loadedFrom !== 'fresh') store(BAK, JSON.stringify(s));
  }
  try { navigator.storage?.persist?.()?.catch?.(() => {}); } catch { /* not supported */ }

  const p = {
    loadedFrom,
    // true = the save is from a newer version: play, but never write (the newer data stays as it is).
    get readOnly() { return readOnly; },
    oldAdded, // > 0 = progress from an old copy of the game was added at boot (that level)
    get level() { return s.level; }, get xp() { return s.xp; }, get alloc() { return { ...s.alloc }; },
    get choices() { return { ...s.choices }; }, get zoom() { return s.zoom; },
    xpToNext: () => xpToNext(s.level),
    pointsTotal: () => (s.level - 1) * POINTS_PER_LEVEL,
    pointsSpent: () => Object.values(s.alloc).reduce((a, v) => a + (v - STAT_START), 0),
    pointsLeft: () => p.pointsTotal() - p.pointsSpent(),
    // Set a whole allocation at once (stats panel Confirm). Returns false if not valid.
    setAlloc(alloc) {
      if (!isObj(alloc) || Object.keys(alloc).length !== STATS.length) return false;
      if (STATS.some(k => !Number.isInteger(alloc[k]) || alloc[k] < STAT_START || alloc[k] > STAT_MAX)) return false;
      if (STATS.reduce((a, k) => a + alloc[k] - STAT_START, 0) > p.pointsTotal()) return false;
      s.alloc = Object.fromEntries(STATS.map(k => [k, alloc[k]])); changed(); return true;
    },
    resetStats() { for (const k of STATS) s.alloc[k] = STAT_START; changed(); },
    // Skill fork: skill 'runeforge'|'frenzy'|'rupture'|'blink', tier 10|20|30, option 0|1
    choose(skill, tier, option) {
      if (s.level < tier || (option !== 0 && option !== 1) || !upgradeAt(skill, String(tier), option)) return false;
      s.choices[`${skill}.${tier}`] = option; changed(); return true;
    },
    // Set of chosen upgrade ids, e.g. 'twinEcho'
    upgrades() {
      const set = new Set();
      for (const [key, opt] of Object.entries(s.choices)) { const [sk, tier] = key.split('.'); const u = upgradeAt(sk, tier, opt); if (u) set.add(u.id); }
      return set;
    },
    addXp(n) {
      if (s.level >= MAX_LEVEL) return;
      s.xp += n;
      let up = 0;
      while (s.level < MAX_LEVEL && s.xp >= xpToNext(s.level)) { s.xp -= xpToNext(s.level); s.level++; up++; }
      if (up) { changed(); flush(); game.emit('levelup', { level: s.level }); } else save();
    },
    setZoom(t) { s.zoom = t; save(); }, // pinch calls this per touchmove: the write is debounced
    // Last hero position {x, z} (saved every few seconds and on pause); null = start at the camp.
    get pos() { return s.pos ? { ...s.pos } : null; },
    savePos(x, z) { s.pos = { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 }; save(); },
    // Waystones: ids unlocked by touching them ('camp' is always unlocked).
    waystones: () => [...s.waystones],
    unlockWaystone(id) { if (s.waystones.includes(id)) return false; s.waystones.push(id); flush(); game.emit('waystoneUnlocked', { id }); return true; },

    // ---- equipment (Batch B). Items are the saved objects: read them, change them only through these calls.
    bag: () => s.bag,
    equipped: () => ({ ...s.equip }),
    get shards() { return s.shards; },
    bagFull: () => s.bag.length >= IR.bagSize,
    gearMods: () => gearMods(s.equip),
    newId() { const id = 'i' + (s.nextId++).toString(36); save(); return id; },
    // Into the bag; false when the bag is full (the caller keeps the item).
    addItem(it) { if (p.bagFull()) return false; s.bag.push(it); save(); game.emit('bag', p); return true; },
    // Bag item -> its slot; the item that was there takes its place in the bag.
    equip(id) {
      const i = s.bag.findIndex(it => it.id === id); if (i < 0) return false;
      const it = s.bag[i], old = s.equip[it.slot];
      it.isNew = false; s.equip[it.slot] = it;
      if (old) s.bag[i] = old; else s.bag.splice(i, 1);
      changed(); flush(); game.emit('bag', p); return true;
    },
    unequip(slot) {
      const it = s.equip[slot]; if (!it || p.bagFull()) return false;
      s.equip[slot] = null; s.bag.push(it); changed(); flush(); game.emit('bag', p); return true;
    },
    // Bag items only, not locked. Returns the Rune Shards gained (0 = nothing salvaged).
    salvage(ids) {
      let got = 0;
      for (const id of [].concat(ids)) {
        const i = s.bag.findIndex(it => it.id === id); if (i < 0 || s.bag[i].locked) continue;
        got += salvageValue(s.bag[i]); s.bag.splice(i, 1);
      }
      if (got) { p.addShards(got); flush(); game.emit('bag', p); }
      return got;
    },
    addShards(n) { s.shards = clamp(s.shards + Math.max(0, Math.floor(n)), 0, MAX_SHARDS); save(); },
    toggleLock(id) {
      const it = s.bag.find(q => q.id === id) || Object.values(s.equip).find(q => q?.id === id); if (!it) return false;
      it.locked = !it.locked; save(); game.emit('bag', p); return true;
    },
    sortBag(mode) { s.bag = sortItems(s.bag, mode); save(); game.emit('bag', p); },
    markSeen() { let n = 0; for (const it of s.bag) if (it.isNew) { it.isNew = false; n++; } if (n) save(); },
    hasNew: () => s.bag.some(it => it.isNew),
    // Dropped items not picked up yet: [{ item, x, z }] (saved, so a full bag never loses them).
    ground: () => s.ground,
    setGround(list) { s.ground = list.map(g => ({ item: g.item, x: g.x, z: g.z })); save(); },
    uniquesGiven: () => [...s.uniques],
    markUnique(key) { if (!s.uniques.includes(key)) { s.uniques.push(key); save(); } },
    save, flush,
    wipe() { s = { ...freshSave(), oldSeen: s.oldSeen }; changed(); flush(); game.emit('bag', p); }, // oldSeen kept: the old key's progress is not added back
    exportSave() { flush(); return JSON.stringify({ game: 'runeblade', exportedAt: new Date().toISOString(), save: s }); },
    // Accepts an export file or a bare save. Keeps the current save in the backup key first.
    importSave(str) {
      let o; try { o = JSON.parse(str); } catch { return { ok: false, error: 'Not a save file (bad JSON)' }; }
      if (!isObj(o)) return { ok: false, error: 'Not a save file' };
      if ('save' in o || 'game' in o) { if (o.game !== 'runeblade' || !isObj(o.save)) return { ok: false, error: 'Not a Runeblade save' }; o = o.save; }
      if (!('level' in o) || !('alloc' in o)) return { ok: false, error: 'Save data is missing level or stats' };
      if (readOnly) return { ok: false, error: 'This save is from a newer version: update the game first' };
      flush(); store(BAK, JSON.stringify(s));
      s = { ...validateSave(migrateSave(o)), oldSeen: s.oldSeen }; changed(); flush();
      return { ok: true };
    },
  };
  let timer = null;
  // A newer version wrote the save (another tab updated): stop writing, so its data stays.
  function newerOnDisk() { let v = 0; try { v = num(JSON.parse(getRaw(KEY))?.v, 0); } catch { /* unreadable: write the good save */ } if (v > VERSION) { readOnly = true; game.emit('saveReadOnly', {}); } return readOnly; }
  function write() { timer = null; if (!readOnly && !newerOnDisk()) store(KEY, JSON.stringify(s)); }
  function save() { if (!timer) timer = setTimeout(write, SAVE_DELAY_MS); }
  function flush() { if (timer) clearTimeout(timer); write(); }
  function changed() {
    if (game.refreshStats) game.refreshStats(); else game.stats = derive(s.alloc, s.level, mergeMods(game.combat?.statMods?.(), gearMods(s.equip)));
    save(); game.emit('progress', p);
  }
  game.stats = derive(s.alloc, s.level, gearMods(s.equip));
  return p;
}
