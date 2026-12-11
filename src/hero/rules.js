// Pure rules of the hero equipment layer (readiness step 6; no three, no DOM, node-testable: tests/equip.test.mjs).

// '?gear=weapon:runeGreatsword,helmet:none' -> { weapon: 'runeGreatsword', helmet: 'none' }
export function parseGear(str) {
  const out = {};
  for (const part of String(str || '').split(',')) { const [s, id] = part.split(':').map(x => x.trim()); if (s && id) out[s] = id; }
  return out;
}

// Why a catalogue entry cannot be used for a hero model: 'unknown', 'dev' (a dev-only visual without ?devgear) or 'fit' (no `fit` entry for this model:
// no visual without a tuned size; an explicit `fit: { knight: {} }` counts). null = usable.
export function unusable(entry, heroId, devgear) {
  if (!entry) return 'unknown';
  if (entry.dev && !devgear) return 'dev';
  if (!entry.fit || !(heroId in entry.fit)) return 'fit';
  return null;
}

// Which visual (catalogue id, or null = empty) each slot shows. Order: the model's loadout, then the equipped items (only when fromItems; a slot with no
// item keeps the loadout visual; an item with no usable visual leaves the slot empty), then the ?gear override ('none' empties a slot). Candidates for an item:
// its unique's visual, the dev visual (devgear only), the slot default; the first usable one wins. An unknown id, one for another slot, or one that is
// unusable for this hero (unusable()) is ignored (the earlier value stays) and reported in warnings; a dev visual without devgear is skipped silently.
export function resolveGear({ catalogue, heroId = null, devgear = false, loadout = {}, fromItems = false, items = {}, itemVisuals = {}, gear = '' }) {
  const slots = {}, warnings = [];
  const ok = (slot, id, what) => {
    if (catalogue[id]?.slot !== slot) { warnings.push(`${what} ${slot}: unknown id "${id}"`); return false; }
    const why = heroId == null ? null : unusable(catalogue[id], heroId, devgear);
    if (why === 'fit') warnings.push(`${what} ${slot}: "${id}" has no fit for ${heroId}, skipped`);
    return !why;
  };
  for (const [slot, id] of Object.entries(loadout)) slots[slot] = ok(slot, id, 'loadout') ? id : null;
  if (fromItems) {
    for (const [slot, v] of Object.entries(itemVisuals)) {
      const it = items?.[slot]; if (!it) continue;
      slots[slot] = [it.unique && v.uniques?.[it.unique], devgear && v.dev, v.default].filter(Boolean).find(id => ok(slot, id, 'item')) ?? null;
    }
  }
  for (const [slot, id] of Object.entries(parseGear(gear))) {
    if (id === 'none') slots[slot] = null;
    else if (ok(slot, id, 'gear')) slots[slot] = id;
  }
  return { slots, warnings };
}

// State of each hand ('grip' | 'relaxed' | 'open'). entries = the catalogue entries now equipped (a later entry overrides an earlier one, for the hands it names);
// an empty hand is HP.empty. A hand that holds an item (state 'grip') keeps it in every action unless the item lists it in `release` (a two-handed weapon:
// ['l']). held = false (the left-arm IK has let go of the weapon): the supporting hand is HP.loose, not a grip on air.
// Actions: HP.actions[action] = { all: state } (death) or { open: true } (cast, buff): the open hand is the first FREE hand in HP.order (a hand with no item,
// or one released by its item); a released hand that is not chosen is HP.loose.
export function handStates(entries, action, HP, held = true) {
  const s = { r: HP.empty, l: HP.empty }, holds = { r: false, l: false }, rel = new Set();
  for (const e of entries) {
    for (const k of ['r', 'l']) if (e?.hands?.[k]) { s[k] = e.hands[k]; holds[k] = e.hands[k] === 'grip'; }
    for (const k of e?.release || []) rel.add(k);
  }
  if (!held) for (const e of entries) if (e?.offhand) s.l = HP.loose;
  const a = HP.actions?.[action];
  if (a?.all) s.r = s.l = a.all;
  else if (a?.open) {
    const pick = HP.order.find(k => !holds[k] || rel.has(k));
    for (const k of rel) if (k !== pick) s[k] = HP.loose;
    if (pick) s[pick] = 'open';
  }
  return s;
}

// The left hand is pulled to the weapon's offhand point only for a weapon that has one and while no offhand-slot item holds that hand.
// win = the weapon entry's `ik` windows (role -> [after, before end] in clip seconds; t = clip time, dur = clip duration): they replace HP.ik.actions.
export function ikWanted(action, weapon, offhandItem, HP, win = null, t = 0, dur = 0) {
  if (!weapon?.offhand || offhandItem?.hands?.l) return false;
  if (!win) return HP.ik.actions.includes(action);
  const w = win[action]; return !!w && t >= w[0] && t <= dur - w[1];
}

// The left-arm IK windows of a weapon entry for one hero model: `ikFor[modelId]` (windows measured on that model's own clips), else the entry's `ik`
// (windows of the weapon's own clips), else null (no windows: HP.ik.actions).
export const ikWindowsFor = (entry, modelId) => entry?.ikFor?.[modelId] ?? entry?.ik ?? null;

// Default playback speed of a clip started by play() with no explicit timeScale: attacks follow the attack speed (atkScale); another role uses the model's
// `clipSpeed[role]` (a one-shot clip that is longer than the game's lock for that action), else 1.
export const clipScale = (name, atkScale, clipSpeed) => (name === 'attack' || name === 'attack2') ? atkScale : (clipSpeed?.[name] ?? 1);

// comboHold models: a finished attack clip holds its last pose until the next swing crossfades from it. holdT = s left (set at the swing start: swing period +
// HERO.comboResetS). Each frame: holdT counts down; release (back to the base clip) when it is out, or when the hero moves and the clip has finished.
export const holdStep = (holdT, finished, moving, dt) => { if (!(holdT > 0)) return { holdT: 0, release: false }; const t = holdT - dt; return (t <= 0 || (finished && moving)) ? { holdT: 0, release: true } : { holdT: t, release: false }; };

// 1 inside the arm's reach, 0 beyond loseAt x reach, linear between.
export const reachFade = (dist, reach, loseAt) => (dist <= reach ? 1 : dist >= reach * loseAt ? 0 : 1 - (dist - reach) / (reach * (loseAt - 1)));
