// Combat: auto-attack, crits, passives, the 4 skills, upgrade effects, damage numbers, hero damage and death.
// All numbers live in src/combat/rules.js (pure, tested in node) and src/config.js.
import * as THREE from 'three';
import { HERO, HERO_MODELS, SKILLS, ECHO_LOOK, COMBAT_RULES as CR, UPGRADE_VALUES as UV, UNIQUES, DEFAULT_LOADOUT } from './config.js';
import { skillPages } from './echoes/rules.js';
import { rollHit } from './stats.js';
import { showHit, showCrit, showMiss } from './fx/crit.js';
import { toScreen } from './fx/project.js';
import { glowSprite } from './fx/toon.js';
import { createRupture } from './fx/rupture.js';
import * as R from './combat/rules.js';

const RUNE = '#ff4a3a';
const MAGIC = '#b67bff'; // C3: magic damage numbers (Rupture, Cleaving, Burning Glyph)
const HEAL_EVERY = 0.6;  // C3: hero heals add up and show as one green number per 0.6 s
const MEND_COLOR = 0x5cf0b4; // Rune Mend effect (green-cyan, not the echo cyan)
const BASE_GLOW = 0.25; // hero.js default blade glow
const AUTO_FACE_RANGE = 4;
const TRAIL_N = 16; // weapon trail: ribbon samples
const _v = new THREE.Vector3();

// main.js calls the module's exported update/render; init() fills in the real functions.
let impl = {};
export function update(dt, t) { impl.update?.(dt, t); }
export function render(dt) { impl.render?.(dt); }

export async function init(game) {
  const st = R.makeState();
  let ups = new Set();
  const readUps = () => { ups = game.progress?.upgrades?.() || new Set(); R.refreshLimits(st, ups); };
  readUps();
  game.on('progress', readUps);

  const combat = {
    get runes() { return st.runes; }, set runes(v) { st.runes = Math.max(0, Math.min(R.MAX_RUNES, v)); },
    cooldowns: st.cooldowns, cooldownMax: st.cooldownMax, buffs: st.buffs, bloodrush: st.bloodrush, hunger: st.hunger, // hunger: Grave Hunger (C2)
    get blinkCharges() { return st.blinkCharges; }, set blinkCharges(v) { st.blinkCharges = v; },
    lockMove: 0,
    faceLockT: 0, // hero.js: facing does not turn from move input while > 0 (swing start to hit frame)
    statMods: () => R.statMods(st, ups),
    canUse: (skill) => !!game.hero?.alive && busyT <= 0 && R.canUse(st, skill, ups, echoCtx()),
    ready: (skill) => !!game.hero?.alive && R.canUse(st, skill, ups, echoCtx()), // usable now, ignoring the short busy time of a cast (the swap-button dot)
  };
  game.combat = combat;
  // Echo Call needs Rune Awakening and 1+ active echo, Rune Mend Soul Awakening (progress.js); a skill must be equipped on a page: `shown` = the skills of BOTH
  // pages (the HUD shows one page, the cooldowns of the other keep running and AUTO can cast from it). `called` = the echoes are called (kind 'echo' skills need it).
  // Read lazily so a missing module never breaks combat.
  // alive / down = echoes that are up (drawn, alive) / downed right now (the echo skills Echo Command, Echo Burst, Shade Swap and Rise Again read them)
  const _echo = { stage: 0, active: 0, called: false, shown: null, alive: 0, down: 0 };
  const echoCtx = () => {
    const p = game.progress, stage = p?.stage?.() ?? 0;
    _echo.stage = stage; _echo.active = p?.activeEchoes?.()?.length ?? 0; _echo.called = !!p?.echoesCalled;
    _echo.alive = 0; _echo.down = 0;
    for (const a of game.allies?.list || []) { if (a.alive && a.rig) _echo.alive++; else if (a.state === 'downed') _echo.down++; }
    _echo.shown = skillPages(p?.loadout?.() || DEFAULT_LOADOUT, p?.loadout2?.() || [], stage, p?.level ?? 1).equipped; return _echo;
  };
  // Unique passives (Batch C2): the passive ids of the equipped uniques. Kept current on bag and progress changes.
  const readPassives = () => {
    const eq = game.progress?.equipped?.() || {}, ids = [];
    for (const it of Object.values(eq)) if (it?.unique && UNIQUES[it.unique]?.passive) ids.push(UNIQUES[it.unique].passive);
    if (R.setPassives(st, ids)) game.refreshStats?.();
  };
  readPassives();
  game.on('bag', readPassives); game.on('progress', readPassives);

  // ?combattest: stand-ins for modules that are not built yet
  let standInMade = [];
  const testParam = new URLSearchParams(location.search).get('combattest');
  const test = { holdAttack: false };
  if (testParam !== null) {
    const { standIns } = await import('./combat/standins.js');
    standInMade = standIns(game, testParam === 'force');
    window.game = game;
    if (standInMade.includes('hero')) {
      const keys = { j: 'attack', ' ': 'attack' }, sk = { 1: 'runeforge', 2: 'frenzy', 3: 'rupture', 4: 'blink', k: 'blink' };
      addEventListener('keydown', e => { if (keys[e.key]) game.input.attackHeld = true; else if (sk[e.key]) game.input.pressed.add(sk[e.key]); });
      addEventListener('keyup', e => { if (keys[e.key]) game.input.attackHeld = false; });
    }
  }

  // ---------------------------------------------------------------- effects (reused meshes and sprites)
  const fxRoot = new THREE.Group(); fxRoot.name = 'combatFx'; game.scene.add(fxRoot);
  const addMat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

  // rune glyph circle texture (original: ring, tick marks, angular rune strokes)
  const glyphTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const g = c.getContext('2d'); g.translate(128, 128); g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round';
    g.lineWidth = 6; g.beginPath(); g.arc(0, 0, 118, 0, 7); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 100, 0, 7); g.stroke();
    g.lineWidth = 5; for (let i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.beginPath(); g.moveTo(0, -118); g.lineTo(0, -100); g.stroke(); }
    g.lineWidth = 5;
    for (let i = 0; i < 3; i++) { g.rotate(Math.PI * 2 / 3); g.beginPath(); g.moveTo(-22, -84); g.lineTo(0, -52); g.lineTo(22, -84); g.moveTo(-10, -70); g.lineTo(10, -70); g.stroke(); }
    g.beginPath(); g.moveTo(0, -46); g.lineTo(40, 23); g.lineTo(-40, 23); g.closePath(); g.stroke();
    return new THREE.CanvasTexture(c);
  })();
  const glyph = (color, size) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: glyphTex, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.visible = false; fxRoot.add(m); return m;
  };
  const aura = glyph(0xff3a2a, 2.6);        // Frenzy aura under the hero
  const glyphs = [glyph(0xff8a3a, 1), glyph(0xff8a3a, 1), glyph(0xff8a3a, 1)]; // burning glyphs
  const blinkRing = glyph(0xffc060, 1);

  // ---- skills build 1 steps 4 and 5: pooled effects, one rune colour (gold / vermilion, as Blink, Runeforge and the swing arc). Rings reuse the rune glyph texture;
  // the sparks, ghosts and weapon trail below are the shared parts. Nothing is created per cast (only small timer closures, like `later`).
  const RC = { gold: 0xffc060, hot: 0xff6a3a, spark: 0xffd070 };
  const rings = Array.from({ length: 8 }, () => ({ m: glyph(RC.gold, 1), t: 1, dur: 1, s0: 1, s1: 1, op: 1, mode: 0, x: 0, z: 0, follow: false, spin: 0.6 }));
  // mode 0: grows s0 -> s1 and fades out; 1: telegraph (stays s1, brightens); 2: hold (pops in, stays, fades out in the last 0.5 s). follow: centred on the hero. Diameters in m.
  function ringFx(x, z, s0, s1, dur, color, mode = 0, follow = false, op = 0.85) {
    let r = rings.find(q => q.t >= q.dur);
    if (!r) { r = rings[0]; for (const q of rings) if (q.t / q.dur > r.t / r.dur) r = q; } // all busy: reuse the oldest
    r.t = 0; r.dur = dur; r.s0 = s0; r.s1 = s1; r.op = op; r.mode = mode; r.x = x; r.z = z; r.follow = follow;
    r.m.material.color.set(color); r.m.visible = true; return r;
  }
  const METEOR_FALL = 0.45;
  const meteors = Array.from({ length: 2 }, () => { const s = glowSprite(RC.hot, 2.6); s.visible = false; fxRoot.add(s); return { s, t: 0, active: false, x: 0, z: 0 }; });
  const markFx = glowSprite(RC.hot, 1.5); markFx.visible = false; fxRoot.add(markFx); let markM = null; // Dread Mark: a glow over the marked enemy
  const fireDots = Array.from({ length: 16 }, () => ({ m: null, t: 0, tick: 0, dps: 0 })); // Flame Edge burns (Burning Glyph rules: 20 % of the hit per second)
  const frost = { t: 0, x: 0, z: 0, r: 0 };                   // Frost Glyph zone (one at a time: its cooldown is longer than its duration)
  const mover = { t: 0, dur: 1, fx: 0, fz: 0, tx: 0, tz: 0, arc: 0 }; // Skyfall Leap, Rune Lunge, Backstep: the hero glides from -> to

  // swing arcs: a flat sector on the ground, turned to the facing
  const arc = (deg) => {
    const grp = new THREE.Group(), geo = new THREE.RingGeometry(0.5, 1, 28, 1, -deg / 2 * Math.PI / 180, deg * Math.PI / 180);
    const mesh = new THREE.Mesh(geo, addMat(0xff5a3a, 0)); mesh.rotation.x = -Math.PI / 2; grp.add(mesh); grp.visible = false; fxRoot.add(grp);
    return { grp, mat: mesh.material };
  };
  const slash = arc(HERO.attackArcDeg);

  // Rune Rupture effect (A3, pooled, built once). A failed load leaves the skill without its picture; damage and rules do not change.
  let ruptureFx = null;
  const characters = (out) => { // roots drawn black in the Rupture ink frame: hero, live monsters, echoes
    const h = hero(); if (h?.obj) out.push(h.obj);
    for (const m of game.monsters) if (m.alive && m.obj && Math.abs(m.pos.x - h.pos.x) < 22 && Math.abs(m.pos.z - h.pos.z) < 22) out.push(m.obj); // only the ones near the screen
    for (const a of game.allies?.list || []) if (a.obj) out.push(a.obj);
  };
  try { ruptureFx = await createRupture({ scene: game.scene, camera: game.camera, pass: game.rupturePass, characters, base: new URL('../assets/fx/rupture/', import.meta.url).href }); }
  catch (e) { console.warn('combat: Rune Rupture effect not loaded (' + (e?.message || e) + ')'); }

  // sparks: pooled glow sprites
  const sparks = [];
  for (let i = 0; i < 64; i++) { const s = glowSprite(0xff6a3a, 0.3); s.visible = false; fxRoot.add(s); sparks.push({ s, vx: 0, vy: 0, vz: 0, life: 0, max: 1, size: 0.3 }); }
  let sparkI = 0;
  const burstSparks = (x, y, z, n, color, speed, size = 0.3) => {
    for (let i = 0; i < n; i++) {
      const p = sparks[sparkI++ % sparks.length], a = Math.random() * 6.283, up = 0.3 + Math.random();
      p.s.position.set(x, y, z); p.s.material.color.set(color); p.s.visible = true;
      p.vx = Math.cos(a) * speed * (0.4 + Math.random()); p.vz = Math.sin(a) * speed * (0.4 + Math.random()); p.vy = up * speed * 0.8;
      p.life = p.max = 0.35 + Math.random() * 0.25; p.size = size * (0.6 + Math.random() * 0.8);
    }
  };
  // afterimages for Blink: pooled sprites
  const ghosts = [];
  for (let i = 0; i < 8; i++) { const s = glowSprite(0xff4a3a, 1.6); s.visible = false; fxRoot.add(s); ghosts.push({ s, life: 0 }); }

  // weapon trail: one pooled ribbon (TRAIL_N samples of blade tip + blade base, newest first), no allocation per frame
  const trail = (() => {
    const pos = new Float32Array(TRAIL_N * 6), col = new Float32Array(TRAIL_N * 8), age = new Float32Array(TRAIL_N).fill(99), idx = [];
    for (let i = 0; i < TRAIL_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const geo = new THREE.BufferGeometry(), pa = new THREE.BufferAttribute(pos, 3), ca = new THREE.BufferAttribute(col, 4);
    pa.setUsage(THREE.DynamicDrawUsage); ca.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', pa); geo.setAttribute('color', ca); geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 3; fxRoot.add(mesh);
    return { pos, col, age, pa, ca, geo, mesh, tip: new THREE.Vector3(), base: new THREE.Vector3(), segs: 0, was: false };
  })();
  function trailStep(dt, sampling) {
    const T = trail, h = hero();
    for (let i = 0; i < TRAIL_N; i++) T.age[i] += dt;
    if (sampling && h.bladeTip && h.bladeBase) {
      if (!T.was) T.age.fill(99);
      T.pos.copyWithin(6, 0, (TRAIL_N - 1) * 6); T.age.copyWithin(1, 0, TRAIL_N - 1);
      h.bladeTip(T.tip); h.bladeBase(T.base);
      T.pos[0] = T.tip.x; T.pos[1] = T.tip.y; T.pos[2] = T.tip.z; T.pos[3] = T.base.x; T.pos[4] = T.base.y; T.pos[5] = T.base.z; T.age[0] = 0;
    }
    T.was = sampling;
    const forge = st.buffs.runeforge > 0 || st.buffs.flame > 0, g = forge ? 0.62 : 0.29, b = forge ? 0.45 : 0.23, amax = forge ? 1 : 0.7;
    let live = 0;
    for (let i = 0; i < TRAIL_N; i++) {
      const k = 1 - T.age[i] / CR.trailFade, a = k > 0 ? k * amax : 0, o = i * 8;
      if (k > 0) live++;
      T.col[o] = T.col[o + 4] = 1; T.col[o + 1] = T.col[o + 5] = g; T.col[o + 2] = T.col[o + 6] = b;
      T.col[o + 3] = a; T.col[o + 7] = a * 0.3;
    }
    T.segs = Math.max(0, live - 1); T.mesh.visible = T.segs > 0;
    if (T.segs > 0) { T.geo.setDrawRange(0, T.segs * 6); T.pa.needsUpdate = true; T.ca.needsUpdate = true; }
  }

  const timed = []; // one-shot fades { t, dur, fn(k) }
  const fade = (dur, fn) => timed.push({ t: 0, dur, fn });

  const placeFlat = (obj, x, z, y = 0.08) => { const gy = game.world?.heightAt?.(x, z) ?? 0; obj.position.set(x, gy + y, z); };
  function showArc(a, facing, k, color, scale) {
    a.grp.visible = true; a.mat.color.set(color); a.grp.scale.setScalar(scale);
    a.grp.rotation.y = facing + Math.PI / 2; placeFlat(a.grp, game.hero.pos.x, game.hero.pos.z, 0.12);
    fade(0.22, (kk) => { a.mat.opacity = 0.75 * (1 - kk); if (kk >= 1) a.grp.visible = false; });
  }

  // ---------------------------------------------------------------- helpers
  let busyT = 0, swingT = 0, sw = { slash: false, step: 0, t: 0 }, dashT = 0, invulnT = 0, trailT = 0, respawnT = 0, shake = 0, dead = false, glowOn = false;
  let queued = null, queuedT = 0; // one skill tap buffered while busy, so quick taps are not lost
  const pending = []; // delayed actions { t, fn }
  const later = (t, fn) => pending.push({ t, fn });
  const dash = { from: new THREE.Vector3(), to: new THREE.Vector3(), dur: 0.15 };
  const burning = []; // { x, z, t, tick, dmg, mesh }
  const lastMods = { atkPct: NaN, aps: NaN, critChance: NaN, critDmg: NaN };
  game.fxCount = 0;
  const hero = () => game.hero;
  const liveBuf = [], frontBuf = []; // reused: live() and inFront() results are valid until the next call
  const live = () => { liveBuf.length = 0; for (const m of game.monsters) if (m.alive) liveBuf.push(m); return liveBuf; };
  const heroXZ = () => ({ x: hero().pos.x, z: hero().pos.z });
  const dist = (m) => Math.hypot(m.pos.x - hero().pos.x, m.pos.z - hero().pos.z);
  const refresh = () => game.refreshStats?.();

  function autoFace() {
    let best = null, bd = AUTO_FACE_RANGE;
    for (const m of live()) { const d = dist(m); if (d < bd) { bd = d; best = m; } }
    if (best) hero().facing = R.facingTo(best.pos.x - hero().pos.x, best.pos.z - hero().pos.z);
    return best;
  }
  const _arcM = { x: 0, z: 0, r: 0 };
  function inFront(range, arcDeg) {
    frontBuf.length = 0;
    for (const m of game.monsters) {
      if (!m.alive) continue;
      _arcM.x = m.pos.x; _arcM.z = m.pos.z; _arcM.r = m.radius || 0;
      if (R.inArc(hero().pos.x, hero().pos.z, hero().facing, arcDeg, range, _arcM)) frontBuf.push(m);
    }
    return frontBuf;
  }

  // Damage number over a monster (or the hero). kind: 'magic' (violet) | 'miss' ("MISS") | 'heal' (green, over the hero) | ''.
  // The menu setting: 'off' shows none, 'crits' only crits.
  function number(m, dmg, crit, slot = 0, kind = '') {
    const dn = game.settings?.dmgNumbers;
    if (!game.layer || !game.camera || dn === 'off' || (dn === 'crits' && !crit)) return;
    const h = m === hero() ? HERO.height / 2 : m.height ?? Math.max(0.8, (m.radius || 0.5) * 2);
    const p = toScreen(_v.set(m.pos.x, m.pos.y + h * 2, m.pos.z));
    if (!p.visible) return;
    const x = p.x + (Math.random() - 0.5) * 36 + slot * 14, y = p.y - slot * 16;
    if (kind === 'miss' || kind === 'heal') showMiss(game.layer, x, y, kind === 'heal' ? '+' + dmg.toLocaleString('en-US') : 'MISS', kind === 'heal' ? 'heal' : m === hero() ? 'evade' : 'miss');
    else if (crit) showCrit(game.layer, x, y, dmg, { rune: kind === 'magic' ? MAGIC : RUNE });
    else showHit(game.layer, x, y, dmg, kind === 'magic' ? MAGIC : undefined);
  }

  // One damage instance on a monster: hit(), event, number, sparks.
  function deal(m, dmg, crit, source, slot = 0, kind = '') {
    if (!m.alive) return;
    m._cbSource = source;
    const before = Math.max(0, m.hp ?? dmg);
    m.hit?.(dmg, { crit, source });
    if (game.stats.lifesteal > 0 && source !== 'glyph') healHp(Math.min(dmg, before) * game.stats.lifesteal / 100); // gear lifesteal, not on burn ticks
    game.emit('hit', { monster: m, dmg, crit });
    number(m, dmg, crit, slot, kind);
    if (crit && (source === 'attack' || source === 'rupture')) { // hit-stop: hero animation and the struck monster freeze for a moment
      if (m.alive) m.stopT = m.boss ? CR.hitStopBoss : CR.hitStop;
      hero().hitStop?.(CR.hitStop);
      if (source === 'attack') shake = Math.max(shake, CR.critShake);
    }
    burstSparks(m.pos.x, m.pos.y + (m.radius || 0.5), m.pos.z, crit ? 10 : 4, crit ? 0xffd070 : 0xff6a3a, crit ? 4.5 : 3, crit ? 0.4 : 0.28);
  }

  // All hero heals go through healHp: heal power (INT + gear) adds its percent. show = false: not in the heal numbers (regen out of combat).
  let healAcc = 0, healT = 0;
  function healHp(amount, show = true) {
    const h = hero(); if (!h || !h.alive || amount <= 0) return;
    const before = h.hp;
    h.hp = Math.min(game.stats.maxHp, h.hp + amount * (1 + (game.stats.healPower || 0) / 100));
    if (show) healAcc += h.hp - before;
  }
  function heal(pct) { healHp(Math.round(game.stats.maxHp * pct / 100)); }
  const heroLevel = () => game.progress?.level ?? 1;
  // C3: a physical hit (normal attack, echo strike, Phantom Blade, Rune Trail) can miss. Magic never misses.
  const misses = (m) => Math.random() < R.missChance(game.stats.hit, m, heroLevel());
  const physF = () => 1 + (game.stats.physSkill || 0) / 100; // STR bonus on physical skills
  // A hero crit: passives
  function critPassives() {
    const r = R.onCrit(st, ups);
    heal(r.healPct);
    return r;
  }

  // ---------------------------------------------------------------- normal attack
  function startSwing() {
    const aps = game.stats.aps, period = 1 / aps;
    swingT = period; autoFace();
    const h = hero();
    h.attackTimeScale?.(aps);
    const role = R.nextAttackRole(sw, !!h.hasClip?.('attack3'), period, HERO.comboResetS); // 3-hit combo for a hero with an attack3 clip, else the 2-step alternation
    const hitAt = R.swingHitAt(HERO_MODELS[h.model]?.hitAt, role); // Mixamo model: the blade strike of its clip
    h.play?.(role, { once: true });
    combat.lockMove = Math.max(combat.lockMove, 0.15);
    combat.faceLockT = hitAt * period; trailT = period * 0.75;
    game.emit('swing', {});
    later(hitAt * period, swingHit);
  }

  function swingHit() {
    if (!hero()?.alive) return;
    const targets = inFront(HERO.attackRange, HERO.attackArcDeg);
    showArc(slash, hero().facing, 0, 0xff6a3a, HERO.attackRange);
    let landed = false, crit = false, first = true;
    for (const m of [...targets]) { const r = normalHit(m, first); if (r.landed) { landed = true; first = false; } if (r.crit) crit = true; }
    if (landed) st.buffs.backstep = 0; // Backstep: the boost is for the next normal attack that lands
    if (R.onSwing(st, landed, crit)) refresh(); // C3-2: +1 Rune per 4 landed swings with no crit
  }

  // Returns { landed, crit }. A miss: no damage, crit, Rune, heal, lifesteal or on-hit effect; a forced crit waits for the next landed hit.
  function normalHit(m, first) {
    if (misses(m)) { number(m, 0, false, 0, 'miss'); return { landed: false, crit: false }; }
    const forced = first && st.nextCrit;
    const killing = forced && ups.has('killingStep') ? R.BLINK_KILLING_MULT * physF() : 1;
    if (forced) st.nextCrit = false;
    const r = rollHit(game.stats, Math.random, { mult: R.normalMult(st) * killing, forceCrit: forced });
    deal(m, r.dmg, r.crit, 'attack');
    if (st.buffs.flame > 0) applyBurn(m, r.dmg); // Flame Edge: hero hits burn
    const gained = R.onFirstHit(st) || 0;
    if (r.crit) { critPassives(); refresh(); }
    else { heal(R.HIT_HEAL_PCT); if (gained) refresh(); } // C3-12: Crimson Edge on a landed hit with no crit
    if (st.buffs.runeforge > 0) { // echo strike at 50% (75% twinEcho), a physical skill: can miss, STR bonus
      later(0.1, () => {
        if (!m.alive) return;
        if (misses(m)) { number(m, 0, false, 1, 'miss'); return; }
        const e = rollHit(game.stats, Math.random, { mult: R.echoPct(ups) * R.normalMult(st) * physF(), extraCritChance: ups.has('sparkEcho') ? UV.sparkEchoCrit : 0 });
        deal(m, e.dmg, e.crit, 'echo', 1);
      });
    }
    if (R.phantomDue(st, ups)) {
      later(0.18, () => {
        if (!m.alive) return;
        if (misses(m)) { number(m, 0, false, 2, 'miss'); return; }
        const p = rollHit(game.stats, Math.random, { mult: UV.phantomMult * physF() });
        deal(m, p.dmg, p.crit, 'phantom', 2);
        burstSparks(m.pos.x, m.pos.y + 1, m.pos.z, 8, 0xffe0a0, 5, 0.35);
      });
    }
    return { landed: true, crit: r.crit };
  }

  // ---------------------------------------------------------------- helpers of the new skills (build 1 steps 4 and 5)
  const gy = (x, z) => game.world?.heightAt?.(x, z) ?? 0;
  let lastT = null, lastTAt = -99; // the hero's last hit target = "the target" of the targeted skills (3 s), else the nearest enemy
  game.on('hit', (e) => { if (e?.monster) { lastT = e.monster; lastTAt = game.time; } });
  function nearestEnemy(range) { let best = null, bd = range; for (const m of live()) { const d = dist(m); if (d < bd) { bd = d; best = m; } } return best; }
  const heroTarget = (range) => (lastT?.alive && game.time - lastTAt <= 3 && dist(lastT) <= range ? lastT : nearestEnemy(range));
  // The skill keeps the hero busy for `sec` (no other skill, swing or walking).
  const setBusy = (sec) => { busyT = Math.max(busyT, sec); combat.lockMove = Math.max(combat.lockMove, sec); swingT = Math.max(swingT, sec); };
  // How far the hero can go from his position along (dx, dz) up to maxD (world.blocked, like Blink).
  function pathClear(h, dx, dz, maxD) {
    let d = 0;
    for (let s = 0.25; s <= maxD + 1e-6; s += 0.25) { if (game.world?.blocked?.(h.pos.x + dx * s, h.pos.z + dz * s, h.radius)) break; d = s; }
    return d;
  }
  function startMove(h, tx, tz, dur, arc) { mover.fx = h.pos.x; mover.fz = h.pos.z; mover.tx = tx; mover.tz = tz; mover.dur = dur; mover.t = dur; mover.arc = arc; }
  function afterimages(fx, fz, tx, tz, y) { // the Blink afterimages along a path
    ghosts.forEach((g, i) => { const k = i / (ghosts.length - 1); g.s.position.set(fx + (tx - fx) * k, y + 1.0, fz + (tz - fz) * k); g.s.visible = true; g.life = 0.45 + k * 0.15; });
  }
  // One hit of a new skill. Physical: ATK x STR bonus, can miss (like Rune Trail), burns under Flame Edge. Magic: MATK, never misses. Returns the damage (0 = missed or dead).
  function skillHit(m, mult, magic = false, forceCrit = false, slot = 0) {
    if (!m.alive) return 0;
    if (!magic && misses(m)) { number(m, 0, false, slot, 'miss'); return 0; }
    const r = rollHit(game.stats, Math.random, { mult: mult * (magic ? 1 : physF()), forceCrit, magic });
    deal(m, r.dmg, r.crit, 'skill', slot, magic ? 'magic' : '');
    if (!magic && st.buffs.flame > 0) applyBurn(m, r.dmg);
    return r.dmg;
  }
  // Flame Edge burn on one monster: R.burnPerSec(hit) every second for SKILLS.flameEdge.burnSec s (a new hit refreshes the time and keeps the higher tick).
  function applyBurn(m, dmg) {
    if (!m.alive) return;
    let s = fireDots.find(q => q.m === m && q.t > 0) || fireDots.find(q => q.t <= 0);
    if (!s) { s = fireDots[0]; for (const q of fireDots) if (q.t < s.t) s = q; }
    const same = s.m === m && s.t > 0, dps = R.burnPerSec(dmg);
    s.dps = same ? Math.max(s.dps, dps) : dps; if (!same) s.tick = 1;
    s.m = m; s.t = SKILLS.flameEdge.burnSec;
  }
  // No target for a targeted echo skill: the cooldown drops to 1 s (as Rune Rupture with no target).
  const noTarget = (id) => { st.cooldowns[id] = Math.min(st.cooldowns[id], CR.ruptureRefundCd); };
  const buff2Role = (h) => (h.hasClip?.('buff2') ? 'buff2' : 'buff'); // a model without buff2 (Knight) plays buff
  function meteorFx(x, z, delay) { // Starfall Sigil: a glow falls in the last METEOR_FALL s before the impact
    const q = meteors.find(p => !p.active) || meteors[0];
    q.x = x; q.z = z; q.t = -(delay - METEOR_FALL); q.active = true;
  }
  // Per frame: rings, meteors, the mark glow, burns, the Frost Glyph zone and the hero's glide (Skyfall Leap, Rune Lunge, Backstep). Returns the number of visible effect meshes.
  function skillFxStep(dt, h) {
    let n = 0;
    for (const r of rings) {
      if (r.t >= r.dur) continue;
      r.t += dt; const k = Math.min(1, r.t / r.dur), x = r.follow ? h.pos.x : r.x, z = r.follow ? h.pos.z : r.z;
      let s, o;
      if (r.mode === 0) { s = r.s0 + (r.s1 - r.s0) * (1 - (1 - k) * (1 - k)); o = r.op * (1 - k); }
      else if (r.mode === 1) { s = r.s1; o = r.op * (0.3 + 0.7 * k) * (0.85 + 0.15 * Math.sin(r.t * 18)); }
      else { s = r.s0 + (r.s1 - r.s0) * Math.min(1, r.t / 0.2); o = r.op * Math.min(1, r.t / 0.15, (r.dur - r.t) / 0.5); }
      r.m.scale.setScalar(s); r.m.material.opacity = Math.max(0, o); r.m.rotation.z += dt * 0.6; placeFlat(r.m, x, z, 0.07);
      if (k >= 1) { r.m.visible = false; r.m.material.opacity = 0; } else n++;
    }
    for (const q of meteors) {
      if (!q.active) continue;
      q.t += dt; if (q.t < 0) continue;
      const k = Math.min(1, q.t / METEOR_FALL);
      q.s.visible = k < 1; q.s.position.set(q.x - 3 * (1 - k), gy(q.x, q.z) + 0.6 + 13 * (1 - k), q.z - 3 * (1 - k)); q.s.scale.setScalar(1.6 + 1.2 * k); q.s.material.opacity = 0.5 + 0.5 * k;
      if (k >= 1) q.active = false; else n++;
    }
    if (markM && markM.alive && markM.markT > 0) {
      markFx.visible = true; markFx.position.set(markM.pos.x, markM.pos.y + (markM.height ?? Math.max(0.8, (markM.radius || 0.5) * 2)) * 1.3, markM.pos.z);
      markFx.scale.setScalar(1.3 + 0.25 * Math.sin(game.time * 8)); markFx.material.opacity = 0.75; n++;
    } else { markFx.visible = false; markM = null; }
    for (const s of fireDots) { // Flame Edge burns: one tick per second, magic damage, no lifesteal ('glyph' source)
      if (s.t <= 0) continue;
      if (!s.m.alive) { s.t = 0; continue; }
      s.t -= dt; s.tick -= dt;
      if (s.tick <= 0) { s.tick += 1; deal(s.m, s.dps, false, 'glyph', 0, 'magic'); }
    }
    if (frost.t > 0) { // Frost Glyph: monsters inside keep a short slow (monsters.js ticks it out)
      frost.t -= dt;
      for (const m of live()) if (Math.hypot(m.pos.x - frost.x, m.pos.z - frost.z) <= frost.r + (m.radius || 0.5)) game.monsterStatus?.(m, 'slow', 0.4);
    }
    if (mover.t > 0 && h.alive) {
      mover.t = Math.max(0, mover.t - dt); const k = 1 - mover.t / mover.dur;
      h.pos.x = mover.fx + (mover.tx - mover.fx) * k; h.pos.z = mover.fz + (mover.tz - mover.fz) * k; h.pos.y = gy(h.pos.x, h.pos.z) + mover.arc * Math.sin(Math.PI * k);
    }
    return n;
  }
  game.on('heroDeath', () => { mover.t = 0; frost.t = 0; markM = null; for (const s of fireDots) s.t = 0; game.allies?.setDomain?.(0, 6, 1); }); // a dead hero keeps no skill effects (the timers in `pending` are cleared by the death code)

  // ---------------------------------------------------------------- skills
  // SKILL_FX[id](c, h): the moves and effects of a skill after R.cast paid for it (c = the cast result, h = the hero). Return true to skip the Whispering Runes
  // heal (Rupture heals when its hit lands). Extension recipe (config + rules + this table): the comment above SKILLS in config.js.
  const buffFx = (skill) => (c, h) => {
    h.play?.(R.buffRole(skill, !!h.hasClip?.('buff2')), { once: true }); swingT = Math.max(swingT, 0.3);
    fade(0.5, (k) => { blinkRing.visible = k < 1; blinkRing.material.opacity = 0.8 * (1 - k); blinkRing.scale.setScalar(2 + 4 * k); placeFlat(blinkRing, h.pos.x, h.pos.z, 0.06); blinkRing.material.color.set(skill === 'frenzy' ? 0xff3a2a : 0xffc060); });
    burstSparks(h.pos.x, h.pos.y + 1, h.pos.z, 16, skill === 'frenzy' ? 0xff3a2a : 0xffc060, 4);
    if (c.shield) game.emit('shield', { amount: c.shield });
  };
  const SKILL_FX = {
    runeforge: buffFx('runeforge'),
    frenzy: buffFx('frenzy'),
    runeMend: (c, h) => { // Guardian heal: green-cyan ring + rising sparks; heal over time in update (mendStep), barrier set by R.cast
      h.play?.('cast', { once: true }); swingT = Math.max(swingT, 0.3);
      fade(0.6, (k) => { blinkRing.visible = k < 1; blinkRing.material.opacity = 0.85 * (1 - k); blinkRing.scale.setScalar(1.5 + 3.5 * k); placeFlat(blinkRing, h.pos.x, h.pos.z, 0.06); blinkRing.material.color.set(MEND_COLOR); });
      burstSparks(h.pos.x, h.pos.y + 0.6, h.pos.z, 18, MEND_COLOR, 3.5, 0.5);
      if (c.shield) game.emit('shield', { amount: c.shield });
    },
    echoCall: (c, h) => {
      fade(0.5, (k) => { blinkRing.visible = k < 1; blinkRing.material.opacity = 0.8 * (1 - k); blinkRing.scale.setScalar(2 + 4 * k); placeFlat(blinkRing, h.pos.x, h.pos.z, 0.06); blinkRing.material.color.set(ECHO_LOOK.color); });
      burstSparks(h.pos.x, h.pos.y + 1, h.pos.z, 14, ECHO_LOOK.color, 4);
      game.emit('echoCall', {});
    },
    rupture: (c) => { rupture(c.runesSpent); return true; },
    blink: () => { blink(); },
    // ---- build 1 step 4: physical (ATK) ----
    cycloneEdge: (c, h) => { // spin clip, 3 hits over `span` s on every enemy around the hero
      const S = SKILLS.cycloneEdge; autoFace();
      h.play?.('spin', { once: true }); setBusy(S.span); trailT = S.span;
      for (let i = 0; i < S.hits; i++) later(S.span * (0.22 + 0.33 * i), () => {
        if (!h.alive) return;
        ringFx(h.pos.x, h.pos.z, 1.2, S.radius * 2, 0.3, RC.gold, 0, true);
        burstSparks(h.pos.x, h.pos.y + 1, h.pos.z, 5, RC.spark, 5, 0.3); shake = Math.max(shake, 0.05);
        for (const m of live()) if (dist(m) <= S.radius + (m.radius || 0)) skillHit(m, S.mult, false, false, i);
      });
    },
    runeLunge: (c, h) => { // dash clip: forward, every enemy on the line is hit once
      const S = SKILLS.runeLunge; autoFace();
      const f = R.facingDir(h.facing), d = pathClear(h, f.x, f.z, S.dist), fx = h.pos.x, fz = h.pos.z, tx = fx + f.x * d, tz = fz + f.z * d;
      h.play?.('dash', { once: true }); startMove(h, tx, tz, S.dashSec, 0); setBusy(S.dashSec + 0.1); trailT = S.dashSec + 0.25; combat.faceLockT = S.dashSec + 0.1;
      afterimages(fx, fz, tx, tz, h.pos.y); burstSparks(fx, h.pos.y + 0.8, fz, 10, RC.hot, 4);
      later(S.dashSec * 0.55, () => {
        if (!h.alive) return;
        const px = tx - fx, pz = tz - fz, len2 = px * px + pz * pz || 1;
        for (const m of live()) {
          const t = Math.max(0, Math.min(1, ((m.pos.x - fx) * px + (m.pos.z - fz) * pz) / len2));
          if (Math.hypot(m.pos.x - (fx + px * t), m.pos.z - (fz + pz * t)) <= S.halfWidth + (m.radius || 0.5)) skillHit(m, S.mult);
        }
        ringFx(tx, tz, 1.5, 4, 0.3, RC.gold); shake = Math.max(shake, 0.08);
      });
    },
    fangCombo: (c, h) => { // attack, attack2, attack3 clips fast in a row on the front arc; the last hit always crits
      const S = SKILLS.fangCombo, n = S.mults.length; autoFace();
      setBusy(S.gap * n + 0.12); trailT = S.gap * n + 0.15; combat.faceLockT = S.gap * n;
      for (let i = 0; i < n; i++) {
        const role = ['attack', 'attack2', 'attack3'][i % 3], use = role === 'attack3' && !h.hasClip?.('attack3') ? 'attack2' : role;
        later(i * S.gap, () => { if (h.alive) h.play?.(use, { once: true, timeScale: S.clipScale }); });
        later(i * S.gap + R.swingHitAt(HERO_MODELS[h.model]?.hitAt, use) * S.gap, () => {
          if (!h.alive) return;
          showArc(slash, h.facing, 0, RC.hot, HERO.attackRange);
          for (const m of [...inFront(HERO.attackRange, HERO.attackArcDeg)]) skillHit(m, S.mults[i], false, i === n - 1, i);
          if (i === n - 1) shake = Math.max(shake, 0.1);
        });
      }
    },
    backstep: (c, h) => { // dash clip, hops back and keeps facing; short invulnerable; the next normal attack is boosted (rules: buffs.backstep)
      const S = SKILLS.backstep, f = R.facingDir(h.facing), d = pathClear(h, -f.x, -f.z, S.dist), fx = h.pos.x, fz = h.pos.z, tx = fx - f.x * d, tz = fz - f.z * d;
      h.play?.('dash', { once: true }); startMove(h, tx, tz, S.hopSec, 0.5); setBusy(S.hopSec + 0.05); combat.faceLockT = S.hopSec + 0.15;
      invulnT = Math.max(invulnT, S.invuln); h.invulnerable = true;
      afterimages(fx, fz, tx, tz, h.pos.y); burstSparks(fx, h.pos.y + 0.6, fz, 10, RC.gold, 3.5); ringFx(fx, fz, 1.2, 3, 0.35, RC.gold);
    },
    skyfallLeap: (c, h) => { // cast clip: jump to the target (or forward), slam on landing
      const S = SKILLS.skyfallLeap, m = heroTarget(S.range);
      let dx, dz, d;
      if (m) { dx = m.pos.x - h.pos.x; dz = m.pos.z - h.pos.z; const len = Math.hypot(dx, dz) || 1; dx /= len; dz /= len; d = Math.max(0, len - (m.radius || 0.5) - 1.0); }
      else { const f = R.facingDir(h.facing); dx = f.x; dz = f.z; d = S.blind; }
      d = pathClear(h, dx, dz, d);
      const fx = h.pos.x, fz = h.pos.z, tx = fx + dx * d, tz = fz + dz * d;
      h.facing = R.facingTo(dx, dz); combat.faceLockT = S.leapSec + 0.2;
      h.play?.('cast', { once: true }); startMove(h, tx, tz, S.leapSec, 2.2); setBusy(S.leapSec + 0.2); trailT = S.leapSec;
      burstSparks(fx, h.pos.y + 0.5, fz, 10, RC.hot, 4);
      later(S.leapSec, () => {
        if (!h.alive) return;
        ringFx(tx, tz, 1, S.radius * 2, 0.4, RC.gold); ringFx(tx, tz, 0.5, S.radius * 1.2, 0.25, RC.hot);
        burstSparks(tx, gy(tx, tz) + 0.3, tz, 14, RC.spark, 6, 0.4); shake = Math.max(shake, S.shake);
        for (const q of live()) if (Math.hypot(q.pos.x - tx, q.pos.z - tz) <= S.radius + (q.radius || 0.5)) skillHit(q, S.mult);
      });
    },
    // ---- build 1 step 4: magic (MATK) ----
    runeNova: (c, h) => { // cast clip: a blast around the hero, x MATK = base + perRune x Runes spent
      const S = SKILLS.runeNova, mult = R.novaMult(c.runesSpent); h.play?.('cast', { once: true }); setBusy(0.5); trailT = 0.3;
      later(0.22, () => {
        if (!h.alive) return;
        ringFx(h.pos.x, h.pos.z, 1.2, S.radius * 2, 0.5, RC.gold, 0, true); ringFx(h.pos.x, h.pos.z, 0.8, S.radius * 1.4, 0.35, RC.hot, 0, true);
        burstSparks(h.pos.x, h.pos.y + 0.8, h.pos.z, 8 + 2 * c.runesSpent, RC.spark, 6, 0.4); shake = Math.max(shake, S.shake);
        for (const m of live()) if (dist(m) <= S.radius + (m.radius || 0)) skillHit(m, mult, true);
      });
    },
    runeWard: (c, h) => { // buff clip: barrier of barrierPct max HP (R.cast: the larger barrier wins)
      const S = SKILLS.runeWard; h.play?.('buff', { once: true }); swingT = Math.max(swingT, 0.3);
      ringFx(h.pos.x, h.pos.z, 1.5, 5, 0.6, RC.gold, 0, true);
      if (c.shield) { ringFx(h.pos.x, h.pos.z, 2.2, 2.7, S.barrierSec, RC.gold, 2, true, 0.35); game.emit('shield', { amount: c.shield }); }
      burstSparks(h.pos.x, h.pos.y + 1, h.pos.z, 14, RC.gold, 3.5);
    },
    flameEdge: (c, h) => { // buff2 clip: hero hits burn for SKILLS.flameEdge.duration s (applyBurn)
      h.play?.(buff2Role(h), { once: true }); swingT = Math.max(swingT, 0.3);
      ringFx(h.pos.x, h.pos.z, 1.5, 6, 0.55, RC.hot, 0, true); burstSparks(h.pos.x, h.pos.y + 1, h.pos.z, 18, RC.hot, 4.5, 0.4);
    },
    frostGlyph: (c, h) => { // cast clip: a glyph on the ground; monsters inside are slowed (zone step in update)
      const S = SKILLS.frostGlyph, m = heroTarget(S.range), f = R.facingDir(h.facing);
      const x = m ? m.pos.x : h.pos.x + f.x * 3, z = m ? m.pos.z : h.pos.z + f.z * 3;
      h.play?.('cast', { once: true }); setBusy(0.35);
      frost.t = S.duration; frost.x = x; frost.z = z; frost.r = S.radius;
      ringFx(x, z, 1, S.radius * 2, S.duration, RC.gold, 2); burstSparks(x, gy(x, z) + 0.3, z, 14, RC.spark, 3.5, 0.35);
    },
    starfallSigil: (c, h) => { // cast clip: telegraph circle, a rune meteor `delay` s later
      const S = SKILLS.starfallSigil, m = heroTarget(S.range), f = R.facingDir(h.facing);
      const x = m ? m.pos.x : h.pos.x + f.x * 5, z = m ? m.pos.z : h.pos.z + f.z * 5;
      h.play?.('cast', { once: true }); setBusy(0.35);
      ringFx(x, z, S.radius * 2, S.radius * 2, S.delay, RC.hot, 1, false, 0.9); ringFx(x, z, S.radius * 1.2, S.radius * 1.2, S.delay, RC.gold, 1, false, 0.7);
      meteorFx(x, z, S.delay);
      later(S.delay, () => {
        ringFx(x, z, 1, S.radius * 2.4, 0.5, RC.gold); ringFx(x, z, 0.5, S.radius * 1.3, 0.3, RC.hot);
        burstSparks(x, gy(x, z) + 0.4, z, 16, RC.spark, 7, 0.45); shake = Math.max(shake, S.shake);
        for (const q of live()) if (Math.hypot(q.pos.x - x, q.pos.z - z) <= S.radius + (q.radius || 0.5)) skillHit(q, S.mult, true);
      });
    },
    // ---- build 1 step 5: echo skills (need a called echo; hero hits scale with MATK and Echo power, an echo hit with its own stats.atk) ----
    echoCommand: (c, h) => { // buff clip: every echo that is up strikes the target once
      const S = SKILLS.echoCommand, m = heroTarget(12);
      h.play?.('buff', { once: true }); swingT = Math.max(swingT, 0.3);
      const n = m ? (game.allies?.command?.(m, S.mult) || 0) : 0;
      if (n) { ringFx(m.pos.x, m.pos.z, 1, 4, 0.4, RC.gold); burstSparks(m.pos.x, m.pos.y + 1, m.pos.z, 14, RC.spark, 5, 0.4); } else noTarget('echoCommand');
      ringFx(h.pos.x, h.pos.z, 1.5, 4.5, 0.45, RC.gold, 0, true);
    },
    dreadMark: (c, h) => { // cast clip: echoes deal x echoMult to the marked enemy for `duration` s
      const S = SKILLS.dreadMark, m = heroTarget(S.range);
      h.play?.('cast', { once: true }); setBusy(0.3);
      if (m && game.allies?.mark?.(m, S.duration, S.echoMult)) { markM = m; ringFx(m.pos.x, m.pos.z, 1, 3.2, 0.45, RC.hot); burstSparks(m.pos.x, m.pos.y + 1, m.pos.z, 10, RC.hot, 4, 0.35); } else noTarget('dreadMark');
    },
    soulHarvest: (c, h) => { // cast clip: magic damage around the hero; heals the hero and the echoes by a share of it
      const S = SKILLS.soulHarvest, mult = S.mult * R.echoPowerF(game.stats.echoPower);
      h.play?.('cast', { once: true }); setBusy(0.5); trailT = 0.3;
      later(0.25, () => {
        if (!h.alive) return;
        ringFx(h.pos.x, h.pos.z, 1.5, S.radius * 2, 0.5, RC.gold, 0, true);
        let total = 0;
        for (const m of live()) if (dist(m) <= S.radius + (m.radius || 0)) { total += skillHit(m, mult, true); burstSparks(m.pos.x, m.pos.y + 1, m.pos.z, 2, RC.spark, 2.5, 0.3); }
        if (total > 0) { healHp(total * S.healPct / 100); game.allies?.healAll?.(total * S.echoHealPct / 100); burstSparks(h.pos.x, h.pos.y + 1, h.pos.z, 8, RC.spark, 3); } else noTarget('soulHarvest');
      });
    },
    echoBurst: (c, h) => { // cast clip: the weakest echo explodes (area damage around it) and goes into its recovery time
      const S = SKILLS.echoBurst, dmg = Math.round(game.stats.matk * S.mult * R.echoPowerF(game.stats.echoPower));
      h.play?.('cast', { once: true }); setBusy(0.35);
      const r = game.allies?.burst?.(S.radius, dmg);
      if (r) { ringFx(r.x, r.z, 1, S.radius * 2.4, 0.5, RC.gold); ringFx(r.x, r.z, 0.5, S.radius * 1.4, 0.3, RC.hot); burstSparks(r.x, gy(r.x, r.z) + 0.8, r.z, 14, RC.spark, 6.5, 0.45); shake = Math.max(shake, 0.2); } else noTarget('echoBurst');
    },
    abyssGrasp: (c, h) => { // cast clip: roots the enemies in the area at the target (bosses for less time)
      const S = SKILLS.abyssGrasp, m = heroTarget(S.range), f = R.facingDir(h.facing);
      const x = m ? m.pos.x : h.pos.x + f.x * 4, z = m ? m.pos.z : h.pos.z + f.z * 4;
      h.play?.('cast', { once: true }); setBusy(0.35);
      let n = 0;
      for (const q of live()) if (Math.hypot(q.pos.x - x, q.pos.z - z) <= S.radius + (q.radius || 0.5) && game.monsterStatus?.(q, 'root', S.rootSec)) n++;
      ringFx(x, z, 1, S.radius * 2, S.rootSec + 0.4, RC.hot, 2, false, 0.7); burstSparks(x, gy(x, z) + 0.3, z, 14, RC.hot, 3.5, 0.35);
      if (!n) noTarget('abyssGrasp');
    },
    shadeSwap: (c, h) => { // dash clip: the hero and an echo change places (the echo nearest to the target, else the farthest)
      const m = heroTarget(14), fx = h.pos.x, fz = h.pos.z;
      h.play?.('dash', { once: true }); setBusy(0.3);
      if (game.allies?.swap?.(m ? m.pos : null)) {
        afterimages(fx, fz, h.pos.x, h.pos.z, h.pos.y);
        ringFx(fx, fz, 1, 3.5, 0.35, RC.gold); ringFx(h.pos.x, h.pos.z, 1, 3.5, 0.35, RC.gold);
        burstSparks(fx, h.pos.y + 0.8, fz, 10, RC.gold, 3.5); burstSparks(h.pos.x, h.pos.y + 0.8, h.pos.z, 10, RC.gold, 3.5);
      } else noTarget('shadeSwap');
    },
    sovereignDomain: (c, h) => { // buff2 clip: a field around the hero (follows him); echoes inside deal x echoMult
      const S = SKILLS.sovereignDomain;
      h.play?.(buff2Role(h), { once: true }); swingT = Math.max(swingT, 0.3);
      game.allies?.setDomain?.(S.duration, S.radius, S.echoMult);
      ringFx(h.pos.x, h.pos.z, 2, S.radius * 2, S.duration, RC.gold, 2, true, 0.5); burstSparks(h.pos.x, h.pos.y + 1, h.pos.z, 16, RC.gold, 4);
    },
    riseAgain: (c, h) => { // buff clip: every downed echo is back at once
      h.play?.('buff', { once: true }); swingT = Math.max(swingT, 0.3);
      game.allies?.reviveAll?.();
      ringFx(h.pos.x, h.pos.z, 1.5, 7, 0.6, RC.gold, 0, true); burstSparks(h.pos.x, h.pos.y + 1, h.pos.z, 14, RC.spark, 5);
    },
  };
  for (const id of R.SKILL_IDS) if (!SKILL_FX[id]) console.warn(`runeblade: skill ${id} has no SKILL_FX entry in combat.js`);

  function useSkill(skill) {
    const h = hero(); if (!h?.alive || busyT > 0 || dashT > 0) return;
    const c = R.cast(st, skill, ups, game.stats.maxHp, echoCtx());
    if (!c.ok) return;
    if (!SKILL_FX[skill]?.(c, h)) heal(R.runesHealPct(st, c.runesSpent)); // Whispering Runes (Rupture: when its hit lands, Runes not given back)
    refresh();
    game.emit('skill', { skill });
  }

  function rupture(runes) {
    const h = hero(); autoFace();
    h.play?.('spin', { once: true });
    busyT = 0.55; combat.lockMove = 0.6; swingT = Math.max(swingT, 0.6); trailT = 0.55;
    const mult = R.ruptureMult(runes, ups); // C3-4: x MATK (Magic power is already in MATK: not applied again)
    if (ups.has('gravityRupture')) {
      const f = R.facingDir(h.facing); let i = 0;
      for (const m of live()) {
        if (dist(m) > 6) continue;
        const off = (i++ - 1) * 0.7, side = { x: -f.z, z: f.x }, d = 1.4 + (m.radius || 0.5);
        const nx = h.pos.x + f.x * d + side.x * off, nz = h.pos.z + f.z * d + side.z * off;
        if (!m.boss && game.world?.blocked?.(nx, nz, m.radius || 0.5)) continue; // not into a wall or tree: stays where it is
        m.pos.x = nx; m.pos.z = nz; m.pos.y = game.world?.heightAt?.(nx, nz) ?? m.pos.y; if (m.obj && m.obj.position !== m.pos) { m.obj.position.x = nx; m.obj.position.z = nz; }
      }
    }
    later(0.3, () => {
      if (!h.alive) return;
      const front = inFront(SKILLS.rupture.range, SKILLS.rupture.arcDeg);
      const forced = st.nextCrit, killing = forced && ups.has('killingStep') ? R.BLINK_KILLING_MULT : 1; st.nextCrit = false;
      let base = 0, hits = front.length;
      front.forEach((m) => {
        const r = rollHit(game.stats, Math.random, { mult: mult * killing, forceCrit: true, magic: true });
        base = Math.max(base, r.dmg); deal(m, r.dmg, true, 'rupture', 0, 'magic');
      });
      if (ups.has('cleavingRupture')) {
        for (const m of live()) {
          if (front.includes(m) || dist(m) > 4.5 + (m.radius || 0)) continue;
          const r = rollHit(game.stats, Math.random, { mult: mult * 0.5 * killing, forceCrit: true, magic: true }); deal(m, r.dmg, true, 'rupture', 0, 'magic'); hits++;
        }
      }
      if (!hits) { R.refundRupture(st, runes, forced); refresh(); } // no target: Runes and forced crit back, 1 s cooldown
      else heal(R.runesHealPct(st, runes)); // Whispering Runes
      if (front.length) { critPassives(); refresh(); }
      // effects: Rune Rupture A3 (fx/rupture.js; t = 0 is this hit; no full-screen frames on Low), camera shake
      const f = R.facingDir(h.facing), cx = h.pos.x + f.x * 1.6, cz = h.pos.z + f.z * 1.6;
      ruptureFx?.play({ x: h.pos.x, y: h.pos.y, z: h.pos.z, facing: h.facing, runes: Math.max(1, Math.min(5, runes)), impact: game.gfx?.level !== 'low' });
      shake = CR.ruptureShake;
      if (ups.has('burningGlyph')) {
        const free = glyphs.find(g => !g.visible || g.userData.t <= 0) || glyphs[0];
        const base1 = Math.round((game.stats.matk * mult * game.stats.critDmg / 100) * UV.glyphPct); // MATK, magic
        free.userData = { x: cx, z: cz, t: 3, tick: 1, dmg: base1 }; free.visible = true; free.scale.setScalar(3.4); placeFlat(free, cx, cz, 0.09);
        if (!burning.includes(free)) burning.push(free);
      }
    });
  }

  function blink() {
    const h = hero(), mv = game.input.move;
    let dx = mv.x, dz = mv.z; const len = Math.hypot(dx, dz);
    if (len > 0.1) { dx /= len; dz /= len; } else { const f = R.facingDir(h.facing); dx = f.x; dz = f.z; }
    const w = game.world, step = 0.25;
    let d = 0;
    for (let s = step; s <= SKILLS.blink.distance + 1e-6; s += step) {
      if (w?.blocked?.(h.pos.x + dx * s, h.pos.z + dz * s, h.radius)) break;
      d = s;
    }
    dash.from.copy(h.pos); dash.to.set(h.pos.x + dx * d, h.pos.y, h.pos.z + dz * d);
    dashT = dash.dur; combat.lockMove = dash.dur + 0.05;
    invulnT = R.blinkInvuln(ups); h.invulnerable = true;
    h.play?.('dash', { once: true });
    // afterimage trail
    ghosts.forEach((g, i) => {
      const k = i / (ghosts.length - 1);
      g.s.position.set(dash.from.x + dx * d * k, dash.from.y + 1.0, dash.from.z + dz * d * k); g.s.visible = true; g.life = 0.45 + k * 0.15;
    });
    blinkRing.material.color.set(0xff6a3a);
    // Rune Trail: enemies on the path take 40%. C3-4: physical (ATK, STR bonus, can miss)
    if (ups.has('runeTrail')) {
      for (const m of live()) {
        const px = m.pos.x - dash.from.x, pz = m.pos.z - dash.from.z, t = Math.max(0, Math.min(d, px * dx + pz * dz));
        if (Math.hypot(px - dx * t, pz - dz * t) <= 1.0 + (m.radius || 0.5)) {
          if (misses(m)) { number(m, 0, false, 0, 'miss'); continue; }
          const r = rollHit(game.stats, Math.random, { mult: UV.runeTrailPct * physF() }); deal(m, r.dmg, r.crit, 'trail');
        }
      }
    }
    burstSparks(dash.from.x, dash.from.y + 0.8, dash.from.z, 12, 0xff6a3a, 4);
  }

  // ---------------------------------------------------------------- hero damage
  game.on('heroHit', (e) => {
    const h = hero(); if (!h || !h.alive || dead || h.invulnerable || invulnT > 0) return;
    // C3 FLEE: after Blink and moving out of the area (those come first). e.unavoidable: special attacks that only position or Blink avoid.
    if (!e?.unavoidable && Math.random() < R.evadeChance(game.stats.flee, e?.source, heroLevel())) { number(h, 0, false, 0, 'miss'); game.emit('heroEvade', { source: e?.source }); return; }
    const r = R.hurt(st, e?.dmg ?? 0, game.stats);
    h.hp -= r.hpLoss; calmT = 0;
    if (r.hpLoss > 0) game.emit('heroHurt', { dmg: r.hpLoss });
    if (r.hpLoss > 0) { const b = R.mossguard(st, h.hp, game.stats.maxHp); if (b) game.emit('shield', { amount: b, source: 'mossguard' }); } // Mossguard
    if (r.hpLoss > 0 && busyT <= 0 && dashT <= 0) h.play?.('hit', { once: true });
    if (h.hp <= 0) {
      h.hp = 0; dead = true; h.alive = false;
      R.clearBuffs(st); refresh(); applyGlow();
      respawnT = CR.respawnDelay; pending.length = 0; queued = null; combat.faceLockT = 0; trailT = 0; // no delayed hits after death
      h.play?.('death', { once: true });
      game.input.attackLocked = false;
      game.emit('heroDeath', {});
    }
  });

  // ---------------------------------------------------------------- kills
  // level-up heals to full; out of combat (5 s with no damage taken) HP regenerates 4% per second
  let calmT = 0;
  // a healer echo heals the hero (emitted by echoes.js / monsters.js): heal power does not apply; never when dead
  game.on('echoHeal', (e) => {
    const h = hero(); if (!h || !h.alive || dead || !(e?.amount > 0)) return;
    h.hp = Math.min(game.stats.maxHp, h.hp + e.amount);
  });
  game.on('levelup', () => { const h = hero(); if (h?.alive) h.hp = game.stats.maxHp; });

  game.on('kill', (e) => {
    if (e?.xp) game.progress?.addXp?.(e.xp);
    const src = e?.monster?._cbSource, r = R.onKill(st, ups, src);
    const fed = !!src && hero()?.alive && R.hungerKill(st); // Grave Hunger: hero kills only (an echo kill clears _cbSource)
    if (r.runesGained || r.runeforgeReset || fed) refresh();
  });

  function applyGlow() {
    const want = st.buffs.runeforge > 0 || st.buffs.flame > 0; // Flame Edge lights the blade like Runeforge
    if (want !== glowOn) { glowOn = want; hero()?.setRuneGlow?.(want ? 1.0 : BASE_GLOW); }
  }

  // ---------------------------------------------------------------- per frame
  function update(dt) {
    const h = hero(); if (!h) return;
    game.standInUpdate?.(dt);
    if (combat.lockMove > 0) combat.lockMove = Math.max(0, combat.lockMove - dt);
    if (combat.faceLockT > 0) combat.faceLockT = Math.max(0, combat.faceLockT - dt);
    if (respawnT > 0 && (respawnT -= dt) <= 0) { // game time, so it waits while paused
      respawnT = 0; h.respawn?.(); h.alive = true; h.invulnerable = false; h.hp = game.stats.maxHp; dead = false; invulnT = 0; busyT = 0; dashT = 0; swingT = 0;
    }
    const mendPct = h.alive ? R.mendStep(st, dt) : 0;
    if (mendPct > 0) healHp(game.stats.maxHp * mendPct / 100); // Rune Mend over time (heal power applies)
    if (R.tick(st, dt, ups)) refresh();
    applyGlow();

    // delayed actions
    for (let i = pending.length - 1; i >= 0; i--) { pending[i].t -= dt; if (pending[i].t <= 0) { const p = pending.splice(i, 1)[0]; p.fn(); } }

    if (busyT > 0) busyT -= dt;
    if (swingT > 0) swingT -= dt;
    if (sw.t > 0) sw.t -= dt;
    calmT += dt;
    if (calmT > CR.regenDelay && h.alive && h.hp < game.stats.maxHp) healHp(game.stats.maxHp * CR.regenPct * dt, false);
    if ((healT += dt) >= HEAL_EVERY) { healT = 0; if (healAcc >= 1 && h.alive) number(h, Math.round(healAcc), false, 0, 'heal'); healAcc = 0; }
    if (st.cdr !== (game.stats.cdr || 0)) { st.cdr = game.stats.cdr || 0; R.refreshLimits(st, ups); } // C3: cooldown reduction from gear
    if (invulnT > 0) { invulnT -= dt; if (invulnT <= 0) { invulnT = 0; if (h.alive) h.invulnerable = false; } }

    // Blink dash
    if (dashT > 0) {
      dashT -= dt; const k = 1 - Math.max(0, dashT) / dash.dur;
      h.pos.x = dash.from.x + (dash.to.x - dash.from.x) * k; h.pos.z = dash.from.z + (dash.to.z - dash.from.z) * k;
      h.pos.y = game.world?.heightAt?.(h.pos.x, h.pos.z) ?? h.pos.y;
    }

    if (h.alive) {
      for (const s of game.input.pressed) {
        if (!R.SKILL_IDS.includes(s)) continue;
        if (busyT > 0 || dashT > 0) { queued = s; queuedT = 0.6; } else useSkill(s);
      }
      if (queued) { queuedT -= dt; if (queuedT <= 0) queued = null; else if (busyT <= 0 && dashT <= 0) { const s = queued; queued = null; useSkill(s); } }
      if (game.settings?.autoSkills && busyT <= 0 && dashT <= 0) {
        let any = false, boss = false, n = 0;
        for (const m of live()) if (dist(m) <= CR.autoSkillRadius) { any = true; n++; if (m.boss) boss = true; }
        const a = R.autoSkill(st, ups, { any, boss, n, hpPct: 100 * h.hp / game.stats.maxHp }, echoCtx()); if (a) useSkill(a);
      }
      if ((game.input.attackHeld || game.input.attackLocked || test.holdAttack) && swingT <= 0 && busyT <= 0 && dashT <= 0) startSwing();
    }

    // burning glyphs
    for (let i = burning.length - 1; i >= 0; i--) {
      const g = burning[i], u = g.userData;
      if (u.t <= 0) continue;
      u.t -= dt; u.tick -= dt;
      g.material.opacity = Math.min(0.8, u.t) * (0.7 + 0.3 * Math.sin(game.time * 12)); g.rotation.z += dt * 0.8;
      if (u.tick <= 0) {
        u.tick += 1;
        for (const m of live()) if (Math.hypot(m.pos.x - u.x, m.pos.z - u.z) <= 1.7 + (m.radius || 0.5)) deal(m, Math.max(1, u.dmg), false, 'glyph', 0, 'magic');
      }
      if (u.t <= 0) { g.visible = false; g.material.opacity = 0; }
    }

    // Frenzy aura under the hero
    aura.visible = st.buffs.frenzy > 0;
    if (aura.visible) { placeFlat(aura, h.pos.x, h.pos.z, 0.05); aura.rotation.z -= dt * 1.5; aura.material.opacity = 0.55 + 0.25 * Math.sin(game.time * 8); }

    // one-shot fades, sparks, ghosts
    for (let i = timed.length - 1; i >= 0; i--) { const f = timed[i]; f.t += dt; const k = Math.min(1, f.t / f.dur); f.fn(k); if (k >= 1) timed.splice(i, 1); }
    let sparkN = 0;
    for (const p of sparks) {
      if (!p.s.visible) continue;
      p.life -= dt; if (p.life <= 0) { p.s.visible = false; continue; }
      sparkN++;
      p.vy -= 9 * dt; p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
      p.s.scale.setScalar(p.size * (p.life / p.max)); p.s.material.opacity = p.life / p.max;
    }
    for (const g of ghosts) { if (!g.s.visible) continue; g.life -= dt; if (g.life <= 0) { g.s.visible = false; continue; } g.s.material.opacity = Math.min(1, g.life * 2) * 0.8; }

    // keep stats in step with buff changes (guards against any missed refresh)
    const sm = R.statMods(st, ups);
    if (sm.atkPct !== lastMods.atkPct || sm.aps !== lastMods.aps || sm.critChance !== lastMods.critChance || sm.critDmg !== lastMods.critDmg) { Object.assign(lastMods, sm); refresh(); }
    if (trailT > 0) trailT -= dt;
    trailStep(dt, trailT > 0 && h.alive);
    ruptureFx?.update(dt);
    const skillFxN = skillFxStep(dt, h); // build 1 steps 4 and 5: rings, meteor, burns, Frost Glyph zone, the hero's glide
    game.fxCount = trail.segs + sparkN + (ruptureFx?.live || 0) + skillFxN;
  }

  // camera shake: render() runs after the camera update, before the draw
  function render(dt) {
    if (shake > 0 && game.camera) {
      game.camera.position.x += (Math.random() - 0.5) * shake; game.camera.position.y += (Math.random() - 0.5) * shake * 0.6;
      shake = Math.max(0, shake - dt * CR.shakeDecay);
    }
  }

  // test hooks (read only use in tests)
  combat._test = { st, test, get ups() { return ups; }, get ruptureFx() { return ruptureFx; }, standInMade, skillFx: { rings, meteors, fireDots, frost, mover } };
  impl = { update, render };
}
