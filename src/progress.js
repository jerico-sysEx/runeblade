// Level, XP, stat points, skill choices and the save in localStorage.
// Save v4: versioned, validated on load, backup key, corrupt data kept aside, debounced writes, export/import.
// v3 (Batch B) adds equipment: bag, equip (8 slots), shards (Rune Shards), uniques (first-kill record), ground (dropped items), nextId.
// v4 (Batch C1) adds awakening and Rune Echoes: echoes (roster), activeEchoes, echoesCalled, bossKills, trialDone, loadout.
// Downgrade guard: each version has its own keys, so old code (v1-v3) can never write over the newer data. The old keys are read only:
// the first v4 boot migrates them, and progress that an old copy made later (another tab, a cached copy) is added back.
// A save from a newer version is never overwritten: this copy plays read only (p.readOnly) and shows a notice.
import { POINTS_PER_LEVEL, STAT_START, STAT_MAX, MAX_LEVEL, xpToNext, UPGRADES, UNIQUES, ITEM_RULES as IR, ECHO_RULES as ER, ECHO_SOURCES, LOOT_TABLES, MONSTERS, SKILL_POOL } from './config.js';
import { derive, mergeMods } from './stats.js';
import { SLOT_KEYS, validateItem, gearMods, salvageValue, sortItems, isProtected } from './items.js';
import { stageOf, stageInfo, xpNeed, addXp as echoAddXp } from './echoes/rules.js';

const KEY = 'runeblade.save.v4';          // main save, v4 and later
const BAK = 'runeblade.save.v4.bak';      // last good save, written at each boot and before an import
const BAD = 'runeblade.save.corrupt';     // raw text of a main save that could not be read
const V3 = 'runeblade.save.v3', V3_BAK = 'runeblade.save.v3.bak'; // v3 keys: read, never written
const OLD = 'runeblade.save.v1', OLD_BAK = 'runeblade.save.bak'; // v1/v2 keys (data without `v` is v1): read, never written
const VERSION = 4, SAVE_DELAY_MS = 1000, MAX_SHARDS = 1e9, MAX_GROUND = 1000;
// ?echotest (debug perf test): the save is read but never written (p.memOnly), so the test cannot change the player's progress.
const MEM_ONLY = typeof location !== 'undefined' && new URLSearchParams(location.search).has('echotest');
const STATS = ['str', 'agi', 'luk', 'dex', 'vit'];

const noEquip = () => Object.fromEntries(SLOT_KEYS.map(k => [k, null]));
export const freshSave = () => ({ v: VERSION, level: 1, xp: 0, alloc: Object.fromEntries(STATS.map(k => [k, STAT_START])), choices: {}, zoom: 0.5, pos: null, waystones: ['camp'],
  bag: [], equip: noEquip(), shards: 0, uniques: [], ground: [], nextId: 1, echoes: [], activeEchoes: [], echoesCalled: false, bossKills: [], trialDone: false, loadout: [...SKILL_POOL], oldSeen: '' });
// Short fingerprint of the old key's text: a new value means old code wrote it after the last check.
const fingerprint = t => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + '.' + t.length.toString(36); };

const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const num = (v, d) => typeof v === 'number' ? (Number.isFinite(v) ? v : d) : typeof v === 'string' && v.trim() !== '' && Number.isFinite(+v) ? +v : d;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const upgradeAt = (skill, tier, opt) => Object.hasOwn(UPGRADES, skill) && Object.hasOwn(UPGRADES[skill], tier) ? UPGRADES[skill][tier][opt] : undefined;

// v1 -> v2: same fields, adds `v`. v2 -> v3: equipment fields. v3 -> v4: echo fields. validateSave fills the defaults and seeds the boss kills from `uniques`.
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

const isBoss = t => Object.hasOwn(MONSTERS, t) && MONSTERS[t].kind === 'boss';
// Echoes and awakening: known types only, one echo per type, levels and XP in range; active echoes are roster types, no duplicates, cut to the stage's echo count.
// A boss whose unique was given has been killed: that is the first-kill record for old (v3) saves, and its echo is given at level 1.
function validateEchoes(o, level, uniques) {
  const bossKills = [], echoes = [], seen = new Set();
  const addBoss = t => { if (isBoss(t) && !bossKills.includes(t)) bossKills.push(t); };
  if (Array.isArray(o.bossKills)) for (const t of o.bossKills) addBoss(t);
  const seeded = Object.keys(LOOT_TABLES).filter(b => isBoss(b) && uniques.includes(LOOT_TABLES[b].unique));
  seeded.forEach(addBoss);
  if (Array.isArray(o.echoes)) for (const e of o.echoes) {
    if (!isObj(e) || typeof e.type !== 'string' || !Object.hasOwn(ECHO_SOURCES, e.type) || seen.has(e.type)) continue;
    seen.add(e.type);
    const lv = clamp(Math.floor(num(e.level, 1)), 1, ER.maxLevel);
    echoes.push({ type: e.type, level: lv, xp: lv >= ER.maxLevel ? 0 : clamp(num(e.xp, 0), 0, xpNeed(lv) - 1) });
  }
  for (const b of seeded) if (!seen.has(b)) { seen.add(b); echoes.push({ type: b, level: 1, xp: 0 }); }
  const trialDone = o.trialDone === true;
  const room = stageInfo(stageOf({ level, bossKills, trialDone })).echoes;
  const activeEchoes = Array.isArray(o.activeEchoes) ? [...new Set(o.activeEchoes.filter(t => seen.has(t)))].slice(0, room) : [];
  const ids = Array.isArray(o.loadout) ? o.loadout : [];
  const loadout = ids.length === SKILL_POOL.length && new Set(ids).size === ids.length && ids.every(k => SKILL_POOL.includes(k)) ? [...ids] : [...SKILL_POOL];
  return { echoes, activeEchoes, echoesCalled: o.echoesCalled === true, bossKills, trialDone, loadout };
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
  const gear = validateGear(o);
  return { v: VERSION, level, xp, alloc, choices, zoom, pos, waystones, ...gear, ...validateEchoes(o, level, gear.uniques), oldSeen };
}

const getRaw = k => { try { return localStorage.getItem(k); } catch { return null; } };
const store = (k, v) => { if (MEM_ONLY) return false; try { localStorage.setItem(k, v); return true; } catch { return false; } }; // storage full or blocked; ?echotest writes nothing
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
  for (const [k, from] of [[KEY, 'main'], [BAK, 'backup'], [V3, 'old'], [V3_BAK, 'old'], [OLD, 'old'], [OLD_BAK, 'old']]) {
    const r = k === KEY ? main : readKey(k);
    if (r.data) { s = r.data; loadedFrom = from; readOnly = r.from > VERSION; break; }
  }
  s ||= freshSave();
  if (main.bad) console.warn(`runeblade: save unreadable (kept in ${BAD}), loaded from ${loadedFrom}`);
  // Progress that old code made on an old key (v3 or v1) after the last check: take the furthest one when it is ahead (items and echoes stay as they are).
  const v3Raw = getRaw(V3), oldRaw = getRaw(OLD), seen = v3Raw == null && oldRaw == null ? '' : fingerprint((v3Raw ?? '') + '\u0000' + (oldRaw ?? ''));
  if (!readOnly && seen !== s.oldSeen) {
    const ahead = (a, b) => !b || a.level > b.level || (a.level === b.level && a.xp > b.xp);
    let o = null;
    if (loadedFrom !== 'old') for (const c of [readKey(V3).data, readKey(OLD).data]) if (c && ahead(c, o)) o = c;
    if (o && ahead(o, s)) {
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
    memOnly: MEM_ONLY, // ?echotest: progress is kept in memory only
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
      if (up) { changed(); flush(); game.emit('levelup', { level: s.level }); checkStage(); } else save();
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

    // ---- awakening and Rune Echoes (Batch C1). Echo objects are copies: change the roster only through these calls.
    stage: () => stageOf(s),
    echoes: () => s.echoes.map(e => ({ ...e })),
    echo(type) { const e = s.echoes.find(q => q.type === type); return e ? { ...e } : null; },
    // Extraction of a monster type. New: level 1. Already in the roster: its XP grows (dupXp, bosses bossDupXp). Returns { isNew, levels }.
    addEcho(type) {
      if (!Object.hasOwn(ECHO_SOURCES, type)) return { isNew: false, levels: 0 };
      const e = s.echoes.find(q => q.type === type);
      if (!e) { s.echoes.push({ type, level: 1, xp: 0 }); flush(); game.emit('echoes', p); return { isNew: true, levels: 0 }; }
      const levels = echoAddXp(e, isBoss(type) ? ER.bossDupXp : ER.dupXp); save(); game.emit('echoes', p); return { isNew: false, levels };
    },
    // XP for one echo (kills). Returns the levels gained; 'echoes' is emitted on a level-up only.
    addEchoXp(type, n) {
      const e = s.echoes.find(q => q.type === type); if (!e) return 0;
      const levels = echoAddXp(e, n); save(); if (levels) game.emit('echoes', p); return levels;
    },
    activeEchoes: () => [...s.activeEchoes],
    // Roster types only, no duplicates, cut to the stage's echo count. Returns the stored list.
    setActiveEchoes(types) {
      const have = new Set(s.echoes.map(e => e.type)), room = stageInfo(p.stage()).echoes;
      s.activeEchoes = Array.isArray(types) ? [...new Set(types.filter(t => have.has(t)))].slice(0, room) : [];
      save(); game.emit('echoes', p); return [...s.activeEchoes];
    },
    get echoesCalled() { return s.echoesCalled; },
    setEchoesCalled(on) { on = !!on; if (on !== s.echoesCalled) { s.echoesCalled = on; save(); game.emit('echoes', p); } },
    bossKills: () => [...s.bossKills],
    // First kill of an area boss (echoes.js, on a boss kill). Returns true when it is new.
    markBossKill(type) {
      if (!isBoss(type) || s.bossKills.includes(type)) return false;
      s.bossKills.push(type); save(); checkStage(); return true;
    },
    get trialDone() { return s.trialDone; },
    setTrialDone() { if (s.trialDone) return; s.trialDone = true; save(); checkStage(); },
    loadout: () => [...s.loadout],
    // 4 ids, a permutation of SKILL_POOL. Returns false when not valid.
    setLoadout(ids) {
      if (!Array.isArray(ids) || ids.length !== SKILL_POOL.length || new Set(ids).size !== ids.length || !ids.every(k => SKILL_POOL.includes(k))) return false;
      s.loadout = [...ids]; save(); game.emit('progress', p); return true;
    },
    save, flush,
    wipe() { s = { ...freshSave(), oldSeen: s.oldSeen }; stageSeen = 0; changed(); flush(); game.emit('bag', p); game.emit('echoes', p); }, // oldSeen kept: the old key's progress is not added back
    exportSave() { flush(); return JSON.stringify({ game: 'runeblade', exportedAt: new Date().toISOString(), save: s }); },
    // Accepts an export file or a bare save. Keeps the current save in the backup key first.
    importSave(str) {
      let o; try { o = JSON.parse(str); } catch { return { ok: false, error: 'Not a save file (bad JSON)' }; }
      if (!isObj(o)) return { ok: false, error: 'Not a save file' };
      if ('save' in o || 'game' in o) { if (o.game !== 'runeblade' || !isObj(o.save)) return { ok: false, error: 'Not a Runeblade save' }; o = o.save; }
      if (!('level' in o) || !('alloc' in o)) return { ok: false, error: 'Save data is missing level or stats' };
      if (readOnly) return { ok: false, error: 'This save is from a newer version: update the game first' };
      flush(); store(BAK, JSON.stringify(s));
      s = { ...validateSave(migrateSave(o)), oldSeen: s.oldSeen }; stageSeen = p.stage(); changed(); flush(); game.emit('echoes', p); // the imported stage counts as reached: no toast
      return { ok: true };
    },
  };
  let stageSeen = stageOf(s), timer = null;
  // The stage went up (level-up, boss kill, trial win): save at once and emit 'awakening' for each stage reached.
  function checkStage() {
    const st = p.stage();
    if (st <= stageSeen) { stageSeen = st; return; }
    const from = stageSeen; stageSeen = st; flush();
    for (let i = from + 1; i <= st; i++) game.emit('awakening', { stage: i, info: stageInfo(i) });
  }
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
