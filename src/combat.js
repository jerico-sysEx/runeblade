// Combat: auto-attack, crits, passives, the 4 skills, upgrade effects, damage numbers, hero damage and death.
// All numbers live in src/combat/rules.js (pure, tested in node) and src/config.js.
import * as THREE from 'three';
import { HERO, SKILLS, ECHO_LOOK, COMBAT_RULES as CR, UPGRADE_VALUES as UV, UNIQUES, DEFAULT_LOADOUT } from './config.js';
import { shownSkills } from './echoes/rules.js';
import { rollHit } from './stats.js';
import { showHit, showCrit, showMiss } from './fx/crit.js';
import { toScreen } from './fx/project.js';
import { glowSprite } from './fx/toon.js';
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
  };
  game.combat = combat;
  // Echo Call needs Rune Awakening and 1+ active echo, Rune Mend Soul Awakening (progress.js); a loadout skill must be on a button
  // (shown: the same list as the HUD). Read lazily so a missing module never breaks combat.
  const _echo = { stage: 0, active: 0, shown: null };
  const echoCtx = () => {
    const p = game.progress;
    _echo.stage = p?.stage?.() ?? 0; _echo.active = p?.activeEchoes?.()?.length ?? 0;
    _echo.shown = shownSkills(p?.loadout?.() || DEFAULT_LOADOUT, _echo.stage); return _echo;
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
  const burst = glyph(0xff5a3a, 1);         // Rupture burst
  const aura = glyph(0xff3a2a, 2.6);        // Frenzy aura under the hero
  const glyphs = [glyph(0xff8a3a, 1), glyph(0xff8a3a, 1), glyph(0xff8a3a, 1)]; // burning glyphs
  const blinkRing = glyph(0xffc060, 1);

  // swing arcs: a flat sector on the ground, turned to the facing
  const arc = (deg) => {
    const grp = new THREE.Group(), geo = new THREE.RingGeometry(0.5, 1, 28, 1, -deg / 2 * Math.PI / 180, deg * Math.PI / 180);
    const mesh = new THREE.Mesh(geo, addMat(0xff5a3a, 0)); mesh.rotation.x = -Math.PI / 2; grp.add(mesh); grp.visible = false; fxRoot.add(grp);
    return { grp, mat: mesh.material };
  };
  const slash = arc(HERO.attackArcDeg), ruptArc = arc(SKILLS.rupture.arcDeg);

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
    const forge = st.buffs.runeforge > 0, g = forge ? 0.62 : 0.29, b = forge ? 0.45 : 0.23, amax = forge ? 1 : 0.7;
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
  let busyT = 0, swingT = 0, nextSlash = false, dashT = 0, invulnT = 0, trailT = 0, respawnT = 0, shake = 0, dead = false, glowOn = false;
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
    h.play?.(nextSlash ? 'attack2' : 'attack', { once: true }); nextSlash = !nextSlash;
    combat.lockMove = Math.max(combat.lockMove, 0.15);
    combat.faceLockT = R.SWING_HIT_AT * period; trailT = period * 0.75;
    game.emit('swing', {});
    later(R.SWING_HIT_AT * period, swingHit);
  }

  function swingHit() {
    if (!hero()?.alive) return;
    const targets = inFront(HERO.attackRange, HERO.attackArcDeg);
    showArc(slash, hero().facing, 0, 0xff6a3a, HERO.attackRange);
    let landed = false, crit = false, first = true;
    for (const m of [...targets]) { const r = normalHit(m, first); if (r.landed) { landed = true; first = false; } if (r.crit) crit = true; }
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

  // ---------------------------------------------------------------- skills
  function useSkill(skill) {
    const h = hero(); if (!h?.alive || busyT > 0 || dashT > 0) return;
    const c = R.cast(st, skill, ups, game.stats.maxHp, echoCtx());
    if (!c.ok) return;
    if (skill === 'runeforge' || skill === 'frenzy') {
      h.play?.('buff', { once: true }); swingT = Math.max(swingT, 0.3);
      fade(0.5, (k) => { blinkRing.visible = k < 1; blinkRing.material.opacity = 0.8 * (1 - k); blinkRing.scale.setScalar(2 + 4 * k); placeFlat(blinkRing, h.pos.x, h.pos.z, 0.06); blinkRing.material.color.set(skill === 'frenzy' ? 0xff3a2a : 0xffc060); });
      burstSparks(h.pos.x, h.pos.y + 1, h.pos.z, 16, skill === 'frenzy' ? 0xff3a2a : 0xffc060, 4);
      if (c.shield) game.emit('shield', { amount: c.shield });
    } else if (skill === 'runeMend') { // Guardian heal: green-cyan ring + rising sparks; heal over time in update (mendStep), barrier set by R.cast
      h.play?.('cast', { once: true }); swingT = Math.max(swingT, 0.3);
      fade(0.6, (k) => { blinkRing.visible = k < 1; blinkRing.material.opacity = 0.85 * (1 - k); blinkRing.scale.setScalar(1.5 + 3.5 * k); placeFlat(blinkRing, h.pos.x, h.pos.z, 0.06); blinkRing.material.color.set(MEND_COLOR); });
      burstSparks(h.pos.x, h.pos.y + 0.6, h.pos.z, 18, MEND_COLOR, 3.5, 0.5);
      if (c.shield) game.emit('shield', { amount: c.shield });
    } else if (skill === 'echoCall') {
      fade(0.5, (k) => { blinkRing.visible = k < 1; blinkRing.material.opacity = 0.8 * (1 - k); blinkRing.scale.setScalar(2 + 4 * k); placeFlat(blinkRing, h.pos.x, h.pos.z, 0.06); blinkRing.material.color.set(ECHO_LOOK.color); });
      burstSparks(h.pos.x, h.pos.y + 1, h.pos.z, 14, ECHO_LOOK.color, 4);
      game.emit('echoCall', {});
    } else if (skill === 'rupture') rupture(c.runesSpent);
    else if (skill === 'blink') blink();
    if (skill !== 'rupture') heal(R.runesHealPct(st, c.runesSpent)); // Whispering Runes (Rupture: when its hit lands, Runes not given back)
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
      // effects: glyph burst, arc, camera shake
      const f = R.facingDir(h.facing), cx = h.pos.x + f.x * 1.6, cz = h.pos.z + f.z * 1.6;
      burst.visible = true; burst.rotation.z = 0;
      fade(0.7, (k) => { placeFlat(burst, cx, cz, 0.1); burst.scale.setScalar(2.5 + 4 * k); burst.rotation.z = k * 2.4; burst.material.opacity = 0.9 * (1 - k); if (k >= 1) burst.visible = false; });
      showArc(ruptArc, h.facing, 0, 0xffb040, SKILLS.rupture.range);
      burstSparks(cx, h.pos.y + 0.6, cz, 24, 0xffc060, 6, 0.4);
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
    const want = st.buffs.runeforge > 0;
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
        let any = false, boss = false;
        for (const m of live()) if (dist(m) <= CR.autoSkillRadius) { any = true; if (m.boss) boss = true; }
        const a = R.autoSkill(st, ups, { any, boss, hpPct: 100 * h.hp / game.stats.maxHp }, echoCtx()); if (a) useSkill(a);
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
    game.fxCount = trail.segs + sparkN;
  }

  // camera shake: render() runs after the camera update, before the draw
  function render(dt) {
    if (shake > 0 && game.camera) {
      game.camera.position.x += (Math.random() - 0.5) * shake; game.camera.position.y += (Math.random() - 0.5) * shake * 0.6;
      shake = Math.max(0, shake - dt * CR.shakeDecay);
    }
  }

  // test hooks (read only use in tests)
  combat._test = { st, test, get ups() { return ups; }, standInMade };
  impl = { update, render };
}
