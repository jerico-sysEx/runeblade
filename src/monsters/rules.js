// Pure rules of the GLB monster models (readiness step 7; no three, no DOM, node-testable: tests/monster-models.test.mjs).
// A model's `clips` is a role map { idle, move, attack, death, combat?, run?, hit?, attack2?, skill? } -> clip name (config.js MONSTER_MODELS).
import { MONSTER_STATUS as MS } from '../config.js';

export const REQUIRED_ROLES = ['idle', 'move', 'attack', 'death'];
export const ROLES = [...REQUIRED_ROLES, 'combat', 'run', 'hit', 'attack2', 'skill'];
// monsters.js play() key -> role, and the role used when the model has none.
export const KEY_ROLE = { idle: 'idle', combat: 'combat', walk: 'move', run: 'run', hit: 'hit', death: 'death', atk: 'attack' };
export const ROLE_FALLBACK = { combat: 'idle', run: 'move' };

// '?monmodel=burrbit:m2mFoxTest,puffcap:other' -> { burrbit: 'm2mFoxTest', puffcap: 'other' }
export function parseMonModel(str) {
  const out = {};
  for (const part of String(str || '').split(',')) { const [t, k] = part.split(':').map(x => x.trim()); if (t && k) out[t] = k; }
  return out;
}

// parsed override -> { set: { type: key }, warnings } for the monster types and the catalogue given; unknown types or keys are reported and skipped.
export function resolveOverride(parsed, types, catalogue) {
  const set = {}, warnings = [];
  for (const [t, k] of Object.entries(parsed || {})) {
    if (!types.includes(t)) warnings.push(`monmodel: unknown monster type "${t}"`);
    else if (!catalogue[k]) warnings.push(`monmodel: unknown model "${k}"`);
    else set[t] = k;
  }
  return { set, warnings };
}

// Role for a play() key: the model's own role, else its fallback (combat -> idle, run -> move), else null (no clip: the caller skips it).
export function roleOf(clips, key) {
  const r = KEY_ROLE[key]; if (!r) return null;
  if (clips?.[r]) return r;
  const f = ROLE_FALLBACK[r];
  return f && clips?.[f] ? f : null;
}
export const clipName = (clips, key) => { const r = roleOf(clips, key); return r ? clips[r] : null; };

// { key: clip name } for every play() key that has a clip (what play() reads per rig).
export function keyNames(clips) {
  const out = {};
  for (const key of Object.keys(KEY_ROLE)) { const n = clipName(clips, key); if (n) out[key] = n; }
  return out;
}
// { key: timeScale } for the keys whose role has an entry in `speed` (role -> timeScale). The attack is scaled to the telegraph by monsters.js and ignores it.
export function keySpeeds(clips, speed) {
  const out = {};
  for (const key of Object.keys(KEY_ROLE)) { const r = roleOf(clips, key); if (key !== 'atk' && r && speed?.[r] > 0) out[key] = speed[r]; }
  return out;
}

// Problems of a catalogue entry (empty list = valid).
export function validateModel(e) {
  const p = [], str = v => typeof v === 'string' && v.length > 0;
  if (!e || typeof e !== 'object') return ['no entry'];
  if (!str(e.url)) p.push('url');
  if (e.animUrls != null && !(Array.isArray(e.animUrls) && e.animUrls.every(str))) p.push('animUrls');
  if (!(e.scale > 0)) p.push('scale');
  if (e.yaw != null && !Number.isFinite(e.yaw)) p.push('yaw');
  if (e.outline != null && !(e.outline >= 0)) p.push('outline');
  if (!e.clips || typeof e.clips !== 'object') p.push('clips');
  else {
    for (const r of REQUIRED_ROLES) if (!str(e.clips[r])) p.push('clips.' + r);
    for (const [r, n] of Object.entries(e.clips)) { if (!ROLES.includes(r)) p.push('clips.' + r + ' (unknown role)'); else if (!str(n)) p.push('clips.' + r); }
  }
  if (e.speed != null) for (const [r, v] of Object.entries(e.speed)) if (!ROLES.includes(r) || !(v > 0)) p.push('speed.' + r);
  return p;
}

// Clip names that the files do not hold: { missing: required roles (the model cannot be used), dropped: optional roles (removed from the map) }.
export function checkClips(clips, available) {
  const have = new Set(available), missing = [], dropped = [];
  for (const [r, n] of Object.entries(clips || {})) if (!have.has(n)) (REQUIRED_ROLES.includes(r) ? missing : dropped).push(r);
  return { missing, dropped };
}

// ---- monster statuses of the new skills (build 1 steps 4 and 5; numbers: MONSTER_STATUS in config.js). Plain fields on the monster, ticked by monsters.js update:
// slowT / slowMul (x move speed), rootT (no movement; attacks go on), markT / markMult (Dread Mark: echoes deal x markMult). A new status never shortens a longer one.
export const statusSec = (kind, sec, boss) => (kind === 'root' && boss ? sec * MS.root.bossFactor : sec);
export const slowMulOf = boss => (boss ? MS.slow.bossMult : MS.slow.mult);
export function applyStatus(m, kind, sec, mult) {
  if (!m || !m.alive || !(sec > 0)) return false;
  const s = statusSec(kind, sec, m.boss);
  if (kind === 'slow') { m.slowT = Math.max(m.slowT || 0, s); m.slowMul = slowMulOf(m.boss); }
  else if (kind === 'root') m.rootT = Math.max(m.rootT || 0, s);
  else if (kind === 'mark') { m.markT = Math.max(m.markT || 0, s); m.markMult = mult || 2; }
  else return false;
  return true;
}
export function tickStatus(m, dt) {
  if (m.slowT > 0 && (m.slowT -= dt) <= 0) { m.slowT = 0; m.slowMul = 1; }
  if (m.rootT > 0 && (m.rootT -= dt) <= 0) m.rootT = 0;
  if (m.markT > 0 && (m.markT -= dt) <= 0) { m.markT = 0; m.markMult = 1; }
}
export function clearStatus(m) { m.slowT = m.rootT = m.markT = 0; m.slowMul = m.markMult = 1; }
export const speedMul = m => (m.slowT > 0 ? m.slowMul : 1);
// Echo hit factor: Sovereign Domain (the echo stands inside the field) x Dread Mark (the target is marked).
export const echoFactor = (inDomain, domainMult, m) => (inDomain ? domainMult : 1) * (m && m.markT > 0 ? m.markMult : 1);
