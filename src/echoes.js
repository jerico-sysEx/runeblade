// Rune Echoes (Batch C1): extraction on kills, echo XP, Echo Call, the ally specs for monsters.js (game.allies.sync),
// the hero aura at Rune Sovereign, and the Awakening Trial gate. Contract: src/CONTRACT.md (Batch C1 additions, echoes.js).
// The ally bodies, their AI and the trial boss are in monsters.js. Numbers: ECHO_RULES, ECHO_LOOK, AWAKENING, TRIAL (config.js).
// ?echotest (debug only): stage 4 and 4 called echoes in memory only (no save write, no extraction / XP writes), window.__game.
import * as THREE from 'three';
import { ECHO_RULES as ER, ECHO_LOOK, AWAKENING, TRIAL } from './config.js';
import { echoRole, echoStats, extractChance, stageInfo } from './echoes/rules.js';
import { glowSprite } from './fx/toon.js';
import { derive } from './stats.js';

const TEST = typeof location !== 'undefined' && new URLSearchParams(location.search).has('echotest');
const TEST_TYPES = ['graveKnight', 'boneGuard', 'puffcap', 'hexCaller'];
const RITUAL_DUR = 1.2, MAX_RITUALS = 4;

let G, aura = null, runeTex = null, syncT = 0, testCalled = false, trialState = 'idle';
const rituals = [];

const prog = () => G.progress;
const stage = () => (TEST ? 4 : prog()?.stage?.() ?? 0);
function roster() {
  const r = prog()?.echoes?.() ?? [];
  if (!TEST) return r;
  return TEST_TYPES.map(type => r.find(e => e.type === type) || { type, level: 1, xp: 0 }).concat(r.filter(e => !TEST_TYPES.includes(e.type)));
}
const active = () => (TEST ? [...TEST_TYPES] : prog()?.activeEchoes?.() ?? []);
const called = () => (TEST ? testCalled : !!prog()?.echoesCalled);

// Specs for monsters.js: the active echoes while called (and unlocked), else [].
function specs() {
  const p = prog();
  if (!called() || stage() < 1 || !p?.gearMods) return [];
  const gear = p.gearMods(), power = gear.echoPower || 0, list = roster(), out = [];
  const base = derive(p.alloc, p.level, gear, stage()); // hero stats without combat buffs (ECHO_ROLES: hero DPS, no buffs)
  for (const type of active()) {
    const role = echoRole(type); if (!role) continue;
    const e = list.find(q => q.type === type) || { type, level: 1, xp: 0 };
    out.push({ type, role, level: e.level, stats: echoStats(e, base, power) });
  }
  return out;
}
function sync() { syncT = 1; G.allies?.sync?.(specs()); }

/* ---------------------------- kills: boss record, extraction, echo XP ---------------------------- */

// Auto-fill free Echo slots (progress.autoFillEchoes); the UI toasts 'echoAutoFilled'. Not in ?echotest.
function fillEchoes() {
  const added = TEST ? [] : prog()?.autoFillEchoes?.() ?? [];
  if (added.length) G.emit('echoAutoFilled', { types: added });
}

function onKill(e) {
  const m = e?.monster, p = prog(); if (!m?.type || !p?.addEcho || TEST) return;
  if (m.boss && !m.trial) { p.markBossKill(m.type); fillEchoes(); } // the trial boss is not a Grave Knight kill
  if (echoRole(m.type) && Math.random() < extractChance(m)) {
    const r = p.addEcho(m.type), lv = p.echo(m.type)?.level ?? 1;
    if (m.pos) ritual(m.pos.x, m.pos.z, m.boss);
    G.emit('echoExtracted', { type: m.type, isNew: r.isNew, level: lv, levels: r.levels, unlocked: p.stage() >= 1 });
    fillEchoes();
  }
  const xp = m.boss ? ER.bossKillXp : ER.killXp;
  for (const type of p.activeEchoes()) if (p.addEchoXp(type, xp)) G.emit('echoLevel', { type, level: p.echo(type)?.level ?? 1 });
}

function onEchoCall() {
  if (TEST) { testCalled = !testCalled; sync(); G.emit('echoes', prog()); return; }
  const p = prog(); if (!p || p.stage() < 1 || !p.activeEchoes().length) return;
  p.setEchoesCalled(!p.echoesCalled); // emits 'echoes' -> sync
  sync();
}

/* ---------------------------- visuals: rune ring texture, ritual at the corpse, hero aura ---------------------------- */

function runeTexture() {
  if (runeTex) return runeTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), P = Math.PI;
  x.strokeStyle = '#ffffff'; x.lineWidth = 4; x.beginPath(); x.arc(64, 64, 58, 0, P * 2); x.stroke();
  x.lineWidth = 2; x.beginPath(); x.arc(64, 64, 44, 0, P * 2); x.stroke();
  for (let i = 0; i < 8; i++) { // rune ticks between the circles
    const a = i * P / 4; x.beginPath(); x.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); x.lineTo(64 + Math.cos(a + 0.18) * 56, 64 + Math.sin(a + 0.18) * 56); x.stroke();
  }
  runeTex = new THREE.CanvasTexture(c); runeTex.colorSpace = THREE.SRGBColorSpace;
  return runeTex;
}
function flatRing(size) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: runeTexture(), color: ECHO_LOOK.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = 3; mesh.visible = false;
  return mesh;
}
const groundY = (x, z) => G.world?.heightAt?.(x, z) ?? 0;

// Rune ring + rising glow at the corpse, about 1.2 s. Pooled (MAX_RITUALS); the oldest is reused.
function ritual(x, z, big) {
  let r = rituals.find(q => q.t >= RITUAL_DUR);
  if (!r && rituals.length < MAX_RITUALS) {
    r = { ring: flatRing(2), glow: glowSprite(ECHO_LOOK.color, 1), t: RITUAL_DUR, x: 0, z: 0, s: 1 };
    r.glow.visible = false; G.scene.add(r.ring, r.glow); rituals.push(r);
  }
  if (!r) r = rituals.reduce((a, b) => (b.t > a.t ? b : a));
  r.t = 0; r.x = x; r.z = z; r.s = big ? 2 : 1;
  r.ring.visible = r.glow.visible = true;
}
function updateRituals(dt) {
  for (const r of rituals) {
    if (r.t >= RITUAL_DUR) continue;
    r.t += dt; const k = Math.min(1, r.t / RITUAL_DUR), y = groundY(r.x, r.z);
    r.ring.position.set(r.x, y + 0.08, r.z); r.ring.scale.setScalar(r.s * (0.5 + 0.7 * k)); r.ring.rotation.z = k * 2;
    r.ring.material.opacity = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8;
    r.glow.position.set(r.x, y + 0.4 + 2.2 * k, r.z); r.glow.scale.setScalar(r.s * (1.4 - 0.8 * k)); r.glow.material.opacity = 1 - k * k;
    if (k >= 1) r.ring.visible = r.glow.visible = false;
  }
}

/* ---------------------------- module ---------------------------- */

export async function init(game) {
  G = game;
  aura = flatRing(3.2); aura.material.opacity = 0.6; game.scene.add(aura);
  const trial = {
    get state() { return trialState; },
    // stage 3, hero level 40, trial not done, hero alive, no boss fight, away from the camp
    canStart() {
      const p = prog(), h = G.hero, c = G.world?.camp;
      if (!p || !h?.pos || h.alive === false || G.inBossFight || trialState === 'running') return false;
      if (stage() !== AWAKENING.length - 2 || p.level < AWAKENING[AWAKENING.length - 1].level || p.trialDone) return false;
      return !c || Math.hypot(h.pos.x - c.x, h.pos.z - c.z) > TRIAL.campDist;
    },
    start() { if (!trial.canStart()) return false; trialState = 'running'; G.emit('trialStart', {}); return true; },
  };
  game.echoes = { stage, roster, active, called, trial };

  game.on('kill', onKill);
  game.on('echoCall', onEchoCall);
  game.on('levelup', fillEchoes);
  game.on('echoes', sync);
  game.on('awakening', sync);
  game.on('trialEnd', e => {
    trialState = e?.won ? 'won' : 'failed';
    if (e?.won && !TEST) prog()?.setTrialDone?.();
  });
  game.on('ready', () => {
    if (TEST) { testCalled = true; window.__game = game; }
    fillEchoes(); // old saves: fill empty slots once
    sync(); // echoes stay called across reloads (progress.echoesCalled)
  });
}

export function update(dt, t) {
  if ((syncT -= dt) <= 0) sync(); // stats follow hero stats and gear once per second
  updateRituals(dt);
  const h = G.hero, on = !!h?.pos && h.alive !== false && !!stageInfo(stage()).aura;
  aura.visible = on;
  if (on) {
    aura.position.set(h.pos.x, h.pos.y + 0.05, h.pos.z);
    aura.rotation.z = t * 0.4; aura.material.opacity = 0.45 + Math.sin(t * 2.4) * 0.15;
  }
}
