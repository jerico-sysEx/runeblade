// Monsters: spawning, pooling, AI, telegraphed attacks, projectiles, tags, death and respawn.
// Batch C1: ally echoes (game.allies) share the rigs, the rig budget and the push-apart pass; monster targets (m.tgt); the Awakening Trial boss.
// Contract: src/CONTRACT.md (game.monsters, 'kill', 'heroHit', 'bossSpawn', 'bossDeath', game.bossTimers, game.inBossFight, game.allies, 'trialStart' / 'trialEnd').
import * as THREE from 'three';
import { HERO, MONSTERS, MONSTER_MODELS, MONSTER_RULES, ECHO_RULES, ECHO_LOOK, TRIAL, monsterHp, monsterAtk, monsterXp } from './config.js';
import { toScreen } from './fx/project.js';
import { glowSprite, outlineMaterial } from './fx/toon.js';
import { showHit } from './fx/crit.js';
import { puffcap, burrbit, mossback, barkling, gloomwisp } from './monsters/builders.js';
import { loadSkeletons, createSkeletonRig, hasSkeleton } from './monsters/skeletons.js';
import { loadModels, createModelRig, hasModel } from './monsters/models.js';
import { parseMonModel, resolveOverride, applyStatus, tickStatus, clearStatus, speedMul, echoFactor } from './monsters/rules.js';

const Q = new URLSearchParams(location.search);
const TEST = Q.has('montest'), PASSIVE = Q.has('passive');
const ORB_LIFE = 3.5, MAX_ORBS = 24;
const DEATH_FADE = 0.9;

// Per-type look and combat shape. r = body radius, tagY = name tag height, stomp = boss circle radius, orb = ranged projectile colour.
// model = a MONSTER_MODELS key (GLB model; none set yet, tests: ?monmodel=type:key). Without it, or when it failed to load: build (code) or sk (KayKit skeleton).
const VIS = {
  puffcap:       { r: 0.7, tagY: 1.9, build: () => puffcap(Math.random() * 6) },
  burrbit:       { r: 0.6, tagY: 1.8, build: () => burrbit(Math.random() * 6) },
  mossback:      { r: 2.0, tagY: 3.9, stomp: 4.2, build: () => mossback() },
  barkling:      { r: 0.75, tagY: 2.7, build: () => barkling(false, Math.random() * 6) },
  gloomwisp:     { r: 0.6, tagY: 3.5, ranged: true, orb: 0xa77bff, build: () => gloomwisp(Math.random() * 6) },
  elderBarkling: { r: 1.5, tagY: 5.0, stomp: 5.0, build: () => barkling(true) },
  graveThrall:   { r: 0.6, tagY: 2.7, sk: true, atk: '1H_Melee_Attack_Chop' },
  hexCaller:     { r: 0.6, tagY: 3.1, sk: true, ranged: true, orb: 0xc58bff, atk: 'Spellcast_Shoot' },
  boneGuard:     { r: 0.7, tagY: 2.8, sk: true, atk: '1H_Melee_Attack_Chop' },
  graveKnight:   { r: 1.3, tagY: 4.6, stomp: 5.2, sk: true, atk: '2H_Melee_Attack_Chop' },
};
const CLIP = { idle: 'Idle', combat: 'Idle_Combat', walk: 'Walking_D_Skeletons', run: 'Running_C', hit: 'Hit_A', death: 'Death_C_Skeletons' };

// The GLB model of a type once it loaded, else null (the builder / skeleton path). usable = the type has some look to spawn with.
const modelOf = type => { const k = VIS[type]?.model; return k && hasModel(k) ? k : null; };
const usable = type => { const v = VIS[type]; return !!v && (!!modelOf(type) || (v.sk ? hasSkeleton(type) : !!v.build)); };

let game, scene, heightAt = () => 0;
let all = [], active = [], cand = [];
const pools = {}, tagFree = [];
const orbs = [], orbFree = [];
let nextId = 1, refreshT = 0, frame = 0, tagLayerReady = false;
const perf = { sum: 0, n: 0, last: 0 };
const V = new THREE.Vector3();
// allies (echoes): list = game.allies.list (same array for the whole game); cache = one entity per type, reused on a new call
const allies = [], allyCache = new Map(), downUntil = {}, bodies = [];
const ALLY_TEL = 0.3, ALLY_REC = 0.35, ALLY_ORB_SPEED = 11, SLOT_ANG = [0.6, -0.6, 1.35, -1.35];
const TRIAL_TINT = 0x9a5cff;
let lastHitM = null, lastHitT = -99, allyHead = 0, heroWasAlive = true, travelT = 0, trialM = null, trialQuit = false;

const rnd = (a, b) => a + Math.random() * (b - a);
const rint = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const lvl = cfg => rint(cfg.levels[0], cfg.levels[1]);

/* ============================ init ============================ */

export async function init(g) {
  game = g; scene = g.scene;
  all = game.monsters = [];
  game.bossTimers = {};
  game.inBossFight = false;
  injectCss();
  if (TEST) { game.on('heroHit', e => console.log('heroHit', e.dmg, e.source?.type)); game.on('kill', e => console.log('kill', e.monster?.type, e.xp)); }

  let world = game.world;
  let zones = world?.spawnZones, bosses = world?.bossSpots;
  if (!zones) { ({ zones, bosses } = testGroup()); }
  if (world?.heightAt) heightAt = world.heightAt;
  if (TEST && !game.hero) makeFakeHero(zones[0]);
  if (TEST && world && game.hero?.pos) testPlaceHero(zones, bosses);
  if (TEST && !world) makeTestStage(zones[0]);

  const types = new Set();
  for (const z of zones) for (const t of z.types || []) types.add(t);
  for (const t of Object.keys(bosses || {})) types.add(t);
  if (TEST && Q.has('monmodel')) { // test override: ?monmodel=type:key
    const r = resolveOverride(parseMonModel(Q.get('monmodel')), Object.keys(VIS), MONSTER_MODELS);
    for (const [t, k] of Object.entries(r.set)) VIS[t].model = k;
    for (const w of r.warnings) console.warn('monsters:', w);
  }
  await Promise.all([loadSkeletons([...types]), loadModels(Object.values(VIS).map(v => v.model).filter(Boolean))]);

  for (const z of zones) {
    const list = (z.types || []).filter(t => MONSTERS[t] && usable(t));
    if (!list.length) continue;
    const n = z.count || rint(3, 5);
    for (let i = 0; i < n; i++) addMonster(i < list.length ? list[i] : list[rint(0, list.length - 1)], z, null);
  }
  for (const [type, spot] of Object.entries(bosses || {})) {
    if (!MONSTERS[type] || !usable(type)) continue;
    game.bossTimers[type] = 0;
    addMonster(type, null, spot);
  }
  // allies and targets (Batch C1)
  game.allies = { list: allies, sync: syncAllies, recallAll, command: allyCommand, burst: allyBurst, swap: allySwap, reviveAll, healAll, setDomain, mark: allyMark }; // echo skills (combat.js SKILL_FX)
  game.monsterStatus = applyStatus; // (m, 'slow' | 'root' | 'mark', seconds, mult): Frost Glyph, Abyss Grasp, Dread Mark
  allyHead = game.hero?.facing || 0;
  game.on('hit', e => { if (e?.monster) { lastHitM = e.monster; lastHitT = game.time; } }); // the hero's hits only (combat.js)
  game.on('travel', () => { travelT = 0.25; if (trialM) trialQuit = true; }); // hero.js lands after 0.2 s, then the echoes follow; the trial fails
  game.on('trialStart', startTrial);
  if (TEST) window.__mon = { game, all, active, perf, avgMs: () => perf.sum / Math.max(1, perf.n), state: () => all.map(m => [m.type, m.level, m.state, m.alive]) };
}

// ?montest with the real world: move the hero to a zone of ?area= (or a boss spot with ?boss=), offset ?hx= ?hz=; ?n= sets that zone's monster count.
function testPlaceHero(zones, bosses) {
  const a = Q.get('area'), b = Q.get('boss');
  let at = null;
  if (b && bosses?.[b]) at = bosses[b];
  else if (a) { const z = zones.find(z => z.area === a); if (z) { at = z; if (Q.has('n')) z.count = +Q.get('n'); } }
  if (Q.has('god') && game.hero) game.hero.invulnerable = true;
  if (!at) return;
  const h = game.hero.pos, x = at.x + (+Q.get('hx') || 0), z = at.z + (+Q.get('hz') || 0);
  h.set(x, heightAt(x, z), z);
  if (Q.has('zoom')) game.cam?.setZoom?.(+Q.get('zoom'));
  if (Q.has('god')) game.hero.invulnerable = true;
}

function testGroup() {
  const a = Q.get('area') || 'meadow';
  const types = Object.keys(MONSTERS).filter(t => MONSTERS[t].kind !== 'boss' && (a === 'all' || MONSTERS[t].area === a));
  const zone = { area: a === 'all' ? 'meadow' : a, x: 0, z: 0, r: +Q.get('r') || 7, types, count: +Q.get('n') || 5 };
  const boss = Q.get('boss');
  return { zones: [zone], bosses: boss && MONSTERS[boss] ? { [boss]: { x: 0, z: -10 } } : {} };
}

// Debug stand-in for the hero (only with ?montest and no hero.js).
function makeFakeHero(zone) {
  const obj = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 1.2, 4, 10), new THREE.MeshToonMaterial({ color: 0x4a7cff }));
  body.position.y = 1.0; body.castShadow = true; obj.add(body);
  obj.position.set(zone.x + (+Q.get('hx') || 0), 0, zone.z + (Q.has('hz') ? +Q.get('hz') : 10));
  scene.add(obj);
  game.hero = { fake: true, obj, pos: obj.position, facing: 0, hp: 1e9, radius: 0.6, alive: !Q.has('passive'), invulnerable: false, play() {}, respawn() {} };
  const z = +Q.get('zoom'); if (!isNaN(z) && Q.has('zoom')) game.cam?.setZoom?.(z);
}
function makeTestStage(zone) {
  const col = { meadow: 0x5fae48, forest: 0x2d5a45, ruins: 0x5a5068 }[zone.area] || 0x5fae48;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(160, 160), new THREE.MeshToonMaterial({ color: col }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  if (!scene.children.some(o => o.isLight)) {
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x445036, 1.6));
    const sun = new THREE.DirectionalLight(0xfff0d8, 2.4); sun.position.set(12, 22, 10); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 70 }); sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);
  }
  if (!scene.background) scene.background = new THREE.Color(0x9bb6d6);
}

/* ============================ monsters ============================ */

function addMonster(type, zone, spot) {
  const cfg = MONSTERS[type], vis = VIS[type], boss = cfg.kind === 'boss';
  const obj = new THREE.Group(); obj.visible = false; scene.add(obj);
  const m = {
    id: nextId++, type, name: cfg.name, level: 1, boss, obj, pos: obj.position, radius: vis.r, hp: 1, maxHp: 1, alive: true, aggro: false,
    cfg, vis, zone, spot, home: { x: 0, z: 0 }, cr: Math.min(vis.r * 0.7, 1.0), poolKey: type, atk: 0, tgt: null, tauntT: 0, pri: 3,
    state: 'idle', t: 0, cd: 0, yaw: Math.random() * 6.28, moving: false, mvSpeed: 0, wx: null, wz: 0, wT: rnd(0.5, 3), wStuck: 0,
    kx: 0, kz: 0, stopT: 0, hitT: 0, flash: 0, deathT: 0, respT: 0, recDur: 0.6, strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 0, retT: 0, lastHit: -99,
    rig: null, tag: null, d2: 0, sx: 0, sy: 0, svis: false, atkYaw: 0, anim: null,
    slowT: 0, slowMul: 1, rootT: 0, markT: 0, markMult: 1, // statuses of the new skills (monsters/rules.js); cleared by spawnAt, die and deactivate
  };
  m.hit =(dmg, opts) => hitMonster(m, dmg, opts);
  spawnAt(m);
  all.push(m);
  return m;
}

function spawnAt(m) {
  const cfg = m.cfg;
  m.level = lvl(cfg);
  m.maxHp = monsterHp(m.level, cfg.hp); m.hp = m.maxHp; m.atk = monsterAtk(m.level, cfg.atk); m.tgt = null; m.tauntT = 0;
  if (m.spot) { m.home.x = m.spot.x; m.home.z = m.spot.z; }
  else {
    const z = m.zone, w = game.world;
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * z.r * 0.85;
      m.home.x = z.x + Math.cos(a) * r; m.home.z = z.z + Math.sin(a) * r;
      if (!w?.blocked || !w.blocked(m.home.x, m.home.z, m.cr)) break;
    }
  }
  m.pos.set(m.home.x, heightAt(m.home.x, m.home.z), m.home.z);
  m.alive = true; m.aggro = false; m.state = 'idle'; m.t = 0; m.cd = rnd(0.3, 1); m.wx = null; m.wT = rnd(0.5, 3);
  m.kx = m.kz = 0; m.stopT = m.hitT = m.flash = m.deathT = 0; m.retT = 0; clearStatus(m);
  if (m.tag) refreshTagText(m);
}

function hitMonster(m, dmg, opts) {
  if (!m.alive) return;
  dmg = +dmg || 0; opts = opts || {};
  const ally = opts.ally || null;
  if (ally) m._cbSource = null; // combat.js reads _cbSource on 'kill': an ally echo kill is not a hero kill (no Rune Refund / Overforge / Grave Hunger); the hero's own Runeforge echo strike stays a hero kill
  m.hp -= dmg; m.flash = 0.12; m.hitT = 0.35; m.lastHit = game.time;
  const h = game.hero;
  if (!m.aggro && h && h.alive !== false && h.pos && m.state !== 'return') { m.aggro = true; if (m.state === 'idle') m.state = 'chase'; }
  if (m.hp <= 0) { die(m); return; }
  if (ally) { if (m.state !== 'return') allyHitSwitch(m, ally); }   // echo hits: no knockback
  else if (!m.boss && h?.pos) {
    const dx = m.pos.x - h.pos.x, dz = m.pos.z - h.pos.z, d = Math.hypot(dx, dz) || 1, k = opts.crit ? 6 : 4;
    m.kx = dx / d * k; m.kz = dz / d * k;
  }
  if (m.tag) updateHpBar(m);
}

function die(m) {
  m.hp = 0; m.alive = false; m.aggro = false; m.state = 'dead'; m.deathT = 0; m.t = 0; m.tgt = null; m.tauntT = 0; clearStatus(m);
  m.respT = m.trial ? Infinity : m.boss ? m.cfg.respawn : MONSTER_RULES.respawn;
  if (m.boss && !m.trial) game.bossTimers[m.type] = m.respT;
  if (m.tag) m.tag.el.style.display = 'none';
  if (m.rig?.marker) hideMarkers(m.rig);
  game.emit('kill', { monster: m, xp: monsterXp(m.level, m.boss) });
  if (m.trial) { trialM = null; game.emit('trialEnd', { won: true }); } // not a 'bossDeath': no Grave Knight kill
  else if (m.boss) game.emit('bossDeath', { type: m.type });
}
// The trial boss (no respawn) leaves game.monsters after its death animation, or when the trial fails.
function dropMonster(m) {
  const i = all.indexOf(m); if (i >= 0) all.splice(i, 1);
  scene.remove(m.obj);
}

/* ============================ rigs (pooled visuals) ============================ */

function acquireRig(m) {
  const pool = pools[m.poolKey] || (pools[m.poolKey] = []);
  const rig = pool.pop() || makeRig(m);
  rig.phase = Math.random() * 6; rig.cur = null; rig.flashOn = false;
  return rig;
}

function makeRig(m) {
  const vis = m.vis, wrap = new THREE.Group(), mk = modelOf(m.type); wrap.rotation.order = 'YXZ';
  // sk = driven by the mixer (KayKit skeleton or GLB model); names / spd = play() key -> clip name / extra timeScale
  const rig = { type: m.type, names: { ...CLIP, atk: vis.atk }, spd: {}, fading: false, wrap, sk: !!(mk || vis.sk), build: null, mixer: null, clips: null, actions: {}, curAct: null, cur: null, phase: 0, mats: [], toon: [], outlines: [], sprites: [], marker: null, charge: null, aura: null, flashOn: false, pose: { windup: 0, strike: 0 } };
  if (mk) {
    const s = createModelRig(mk);
    wrap.add(s.root); rig.mixer = s.mixer; rig.clips = s.clips; rig.names = s.names; rig.spd = s.spd;
  } else if (vis.sk) {
    const s = createSkeletonRig(m.type);
    wrap.add(s.root); rig.mixer = s.mixer; rig.clips = s.clips; rig.aura = s.aura;
  } else {
    rig.build = vis.build(); wrap.add(rig.build.root);
  }
  wrap.traverse(o => {
    if (o.isMesh) {
      if (o.userData.isOutline) { rig.outlines.push(o); return; }
      const mt = o.material; rig.mats.push({ m: mt, tr: mt.transparent, op: mt.opacity });
      if (mt.isMeshToonMaterial) rig.toon.push(mt);
    } else if (o.isSprite) rig.sprites.push(o);
  });
  if (m.ally) rig.marker = null; // echoes: no red telegraph markers
  else if (vis.stomp) rig.marker = { circle: makeMarker(false), sector: null };
  else if (!vis.ranged) rig.marker = { sector: makeMarker(true), circle: null };
  if (vis.ranged) { rig.charge = glowSprite(m.ally ? ECHO_LOOK.color : vis.orb, 0.1); rig.charge.position.set(0, 1.5, 0.6); rig.charge.visible = false; wrap.add(rig.charge); }
  if (m.tint != null) tintRig(rig, m.tint, !!m.ally); // set once per rig: the pools are kept apart by poolKey
  return rig;
}

// Echo look (emissive tint, outline, glow parts and sprites in ECHO_LOOK.color, no boss aura) or the violet trial boss (emissive only).
const echoOutlines = new Map();
function tintRig(rig, color, ally) {
  rig.tint = new THREE.Color(color).multiplyScalar(0.4);
  for (const mt of rig.toon) mt.emissive.copy(rig.tint);
  if (!ally) return;
  rig.wrap.traverse(o => { if (o.isMesh) o.castShadow = false; }); // echoes cast no shadow (perf: about 13 draw calls per echo)
  const col = new THREE.Color(color);
  for (const o of rig.outlines) {
    let om = echoOutlines.get(o.material);
    if (!om) { const w = parseFloat(String(o.material.customProgramCacheKey?.() || '').slice(7)); om = w > 0 ? outlineMaterial(w, col.getHex()) : o.material; echoOutlines.set(o.material, om); }
    o.material = om;
  }
  for (const e of rig.mats) if (e.m.isMeshBasicMaterial) e.m.color.copy(col);
  for (const s of rig.sprites) s.material.color.copy(col);
  if (rig.aura) { rig.aura.parent?.remove(rig.aura); rig.aura = null; }
}

function releaseRig(m) {
  const rig = m.rig; if (!rig) return;
  m.obj.remove(rig.wrap); if (rig.marker) { hideMarkers(rig); for (const k of ['circle', 'sector']) if (rig.marker[k]) m.obj.remove(rig.marker[k].group); }
  // reset visual state
  rig.fading = false; rig.wrap.scale.set(1, 1, 1); rig.wrap.position.set(0, 0, 0); rig.wrap.rotation.x = 0;
  for (const e of rig.mats) { e.m.transparent = e.tr; e.m.opacity = e.op; e.m.needsUpdate = true; }
  for (const o of rig.outlines) o.visible = true;
  rig.olOn = undefined;
  for (const s of rig.sprites) s.visible = true;
  if (rig.aura) rig.aura.visible = true;
  if (rig.charge) rig.charge.visible = false;
  setFlash(rig, 0);
  if (rig.curAct) { rig.curAct.stop(); rig.curAct = null; } rig.cur = null;
  if (rig.mixer) rig.mixer.stopAllAction();
  (pools[m.poolKey] || (pools[m.poolKey] = [])).push(rig);
  if (m.tag) { m.tag.el.style.display = 'none'; tagFree.push(m.tag); m.tag = null; }
  m.rig = null; m.obj.visible = false;
}

function activate(m) {
  const rig = m.rig = acquireRig(m);
  m.obj.add(rig.wrap); m.obj.visible = true;
  if (rig.marker) for (const k of ['circle', 'sector']) if (rig.marker[k]) m.obj.add(rig.marker[k].group);
  m.tag = acquireTag(); m.tag.lastText = ''; m.tag.lastHp = -1; m.tag.shown = true;
  m.tag.el.className = 'rb-tag' + (m.boss ? ' boss' : '');
  refreshTagText(m); updateHpBar(m);
  m.pos.y = heightAt(m.pos.x, m.pos.z);
  if (m.state === 'dead') m.tag.el.style.display = 'none';
}

function deactivate(m) {
  if (m.alive) { // out of sight: reset
    m.aggro = false; m.state = 'idle'; m.hp = m.maxHp; m.wx = null; m.kx = m.kz = 0; m.tgt = null; m.tauntT = 0; clearStatus(m);
    m.pos.set(m.home.x, heightAt(m.home.x, m.home.z), m.home.z);
  }
  releaseRig(m);
  if (m.trial && !m.alive) dropMonster(m);
}

function play(rig, key, { once = false, ts = 1, fade = 0.2, force = false } = {}) {
  if (!rig.mixer) return;
  const name = rig.names[key]; if (!name) return; // a model without that optional clip (hit): the flash only
  const sp = rig.spd[key] || 1; // per-model speed of the role (never the attack)
  if (rig.cur === key && !force) { if (rig.curAct) rig.curAct.timeScale = ts * sp; return; }
  const clip = THREE.AnimationClip.findByName(rig.clips, name); if (!clip) return;
  const a = rig.actions[name] || (rig.actions[name] = rig.mixer.clipAction(clip));
  a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = once; a.timeScale = ts * sp;
  if (rig.curAct && rig.curAct !== a) a.crossFadeFrom(rig.curAct, fade, false);
  a.play(); rig.curAct = a; rig.cur = key;
  rig.clipDur = clip.duration / sp;
}

function setFlash(rig, v) {
  const on = v > 0; if (!on && !rig.flashOn) return;
  for (const t of rig.toon) { if (rig.tint) t.emissive.copy(rig.tint).addScalar(v * 0.9); else t.emissive.setScalar(v * 0.9); }
  rig.flashOn = on;
}

/* ============================ telegraph markers ============================ */

function makeMarker(sector) {
  const len = sector ? Math.PI * 0.62 : Math.PI * 2, start = sector ? -Math.PI / 2 - len / 2 : 0;
  const mat = (o) => new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const group = new THREE.Group(), inner = new THREE.Group(); inner.rotation.x = -Math.PI / 2; group.add(inner);
  const base = new THREE.Mesh(new THREE.CircleGeometry(1, 40, start, len), mat(0.22));
  const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 40, start, len), mat(0.55));
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.955, 1, 48, 1, start, len), mat(0.95));
  for (const o of [base, fill, rim]) { o.renderOrder = 4; inner.add(o); }
  group.position.y = 0.12; group.visible = false;
  return { group, fill, base, sector, size: 1 };
}
function hideMarkers(rig) { for (const k of ['circle', 'sector']) if (rig.marker?.[k]) rig.marker[k].group.visible = false; }

/* ============================ name tags ============================ */

function injectCss() {
  if (tagLayerReady) return; tagLayerReady = true;
  const s = document.createElement('style');
  s.textContent = `.rb-tag{position:absolute;left:0;top:0;display:none;pointer-events:none!important;text-align:center;white-space:nowrap;will-change:transform;font:700 11px/1.1 system-ui,sans-serif;color:#fff;text-shadow:0 1px 2px #000,0 0 3px #000}
.rb-tag .rb-name{margin-bottom:2px}
.rb-tag .rb-hp{width:44px;height:5px;margin:0 auto;background:rgba(10,8,14,.75);border:1px solid rgba(0,0,0,.8);border-radius:3px;overflow:hidden}
.rb-tag .rb-hp i{display:block;height:100%;background:linear-gradient(#ff6a5a,#d42a2a);transform-origin:0 50%}
.rb-tag.boss{font-size:15px;padding:3px 10px 5px;background:rgba(40,4,6,.6);border:2px solid #e02a2a;border-radius:6px;box-shadow:0 0 8px rgba(255,40,40,.5)}
.rb-tag.boss .rb-hp{width:110px;height:8px}`;
  document.head.appendChild(s);
}
function acquireTag() {
  let t = tagFree.pop();
  if (!t) {
    const el = document.createElement('div'); el.className = 'rb-tag';
    el.innerHTML = '<div class="rb-name"></div><div class="rb-hp"><i></i></div>';
    game.layer.appendChild(el);
    t = { el, name: el.firstChild, bar: el.lastChild.firstChild, lastText: '', lastHp: -1, shown: false, px: -999, py: -999 };
  }
  t.px = t.py = -999;
  return t;
}
function refreshTagText(m) {
  const txt = `${m.name} Lv ${m.level}`;
  if (m.tag.lastText !== txt) { m.tag.name.textContent = txt; m.tag.lastText = txt; }
}
function updateHpBar(m) {
  const r = Math.max(0, m.hp / m.maxHp);
  if (m.tag.lastHp !== r) { m.tag.bar.style.transform = `scaleX(${r})`; m.tag.lastHp = r; }
}

/* ============================ projectiles ============================ */

function takeOrb() {
  let o = orbFree.pop();
  if (!o) {
    if (orbs.length >= MAX_ORBS) return null;
    const group = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const glow = glowSprite(0xa77bff, 1.3); group.add(core, glow);
    scene.add(group); o = { group, glow, x: 0, z: 0, dx: 0, dz: 0, life: 0, dmg: 0, src: null, on: false, ally: null, tgt: null }; orbs.push(o);
  }
  return o;
}
function fireOrb(m, tx, tz) {
  const o = takeOrb(); if (!o) return;
  const dx = tx - m.pos.x, dz = tz - m.pos.z, d = Math.hypot(dx, dz) || 1;
  o.x = m.pos.x + dx / d * 0.7; o.z = m.pos.z + dz / d * 0.7; o.dx = dx / d * MONSTER_RULES.orbSpeed; o.dz = dz / d * MONSTER_RULES.orbSpeed;
  o.life = ORB_LIFE; o.src = m; o.dmg = m.atk; o.on = true; o.ally = null; o.tgt = null;
  o.glow.material.color.set(m.vis.orb); o.group.visible = true;
  o.group.position.set(o.x, heightAt(o.x, o.z) + 1.0, o.z);
}
// Echo orb (ranged and healer echoes): flies to its target and always hits it while it lives.
function fireAllyOrb(a, m) {
  const o = takeOrb(); if (!o) return;
  o.x = a.pos.x; o.z = a.pos.z; o.life = 2; o.dmg = a.stats.atk; o.src = null; o.ally = a; o.tgt = m; o.on = true;
  o.glow.material.color.set(ECHO_LOOK.color); o.group.visible = true;
  o.group.position.set(o.x, heightAt(o.x, o.z) + 1.0, o.z);
}
function orbOff(o) { o.on = false; o.group.visible = false; o.ally = null; o.tgt = null; o.src = null; orbFree.push(o); }
function updateOrbs(dt, t, hero, heroOk) {
  for (const o of orbs) {
    if (!o.on) continue;
    o.life -= dt;
    if (o.ally) {
      const m = o.tgt;
      if (!m.alive || o.life <= 0) { orbOff(o); continue; }
      const dx = m.pos.x - o.x, dz = m.pos.z - o.z, d2 = dx * dx + dz * dz, rr = m.radius + 0.3;
      if (d2 <= rr * rr) { allyDeal(o.ally, m, o.dmg); orbOff(o); continue; }
      const d = Math.sqrt(d2), s = Math.min(ALLY_ORB_SPEED * dt, d);
      o.x += dx / d * s; o.z += dz / d * s;
      o.group.position.set(o.x, heightAt(o.x, o.z) + 1.0, o.z);
      o.glow.scale.setScalar(1.0 + Math.sin(t * 14) * 0.12);
      continue;
    }
    o.x += o.dx * dt; o.z += o.dz * dt;
    o.group.position.set(o.x, heightAt(o.x, o.z) + 1.0, o.z);
    o.glow.scale.setScalar(1.3 + Math.sin(t * 14) * 0.15);
    let hit = false;
    if (heroOk) { const dx = hero.pos.x - o.x, dz = hero.pos.z - o.z; hit = dx * dx + dz * dz < (0.4 + (hero.radius || 0.6)) * (0.4 + (hero.radius || 0.6)); }
    if (hit) game.emit('heroHit', { dmg: o.dmg, source: o.src });
    else for (const a of allies) { // orbs can hit echoes too
      if (!a.alive || !a.rig) continue;
      const dx = a.pos.x - o.x, dz = a.pos.z - o.z, r = 0.4 + a.radius;
      if (dx * dx + dz * dz < r * r) { a.hurt(o.dmg, o.src); hit = true; break; }
    }
    if (hit || o.life <= 0) orbOff(o);
  }
}

/* ============================ movement helpers ============================ */

function tryMove(m, dx, dz) {
  if (m.rootT > 0) return false; // rooted (Abyss Grasp): no movement, no knockback, no push
  const w = game.world, x = m.pos.x, z = m.pos.z;
  if (!w?.blocked || !w.blocked(x + dx, z + dz, m.cr)) { m.pos.x = x + dx; m.pos.z = z + dz; return true; }
  if (!w.blocked(x + dx, z, m.cr)) { m.pos.x = x + dx; return true; }
  if (!w.blocked(x, z + dz, m.cr)) { m.pos.z = z + dz; return true; }
  return false;
}
function turn(m, target, dt, rate = 9) {
  let d = target - m.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  const s = rate * dt; m.yaw += Math.abs(d) <= s ? d : Math.sign(d) * s;
}
function moveToward(m, tx, tz, sp, dt, face = true) {
  const dx = tx - m.pos.x, dz = tz - m.pos.z, d = Math.hypot(dx, dz);
  if (d < 1e-3) return 0;
  if (m.rootT > 0) { if (face) turn(m, Math.atan2(dx, dz), dt); return d; } // rooted: it turns, it does not walk
  const step = Math.min(sp * dt, d);
  tryMove(m, dx / d * step, dz / d * step);
  m.moving = true; m.mvSpeed = sp;
  if (face) turn(m, Math.atan2(dx, dz), dt);
  return d - step;
}

/* ============================ AI ============================ */

function toReturn(m) { m.aggro = false; m.state = 'return'; m.retT = 0; m.wx = null; if (m.rig) hideMarkers(m.rig); }

function startWindup(m, tx, tz) {
  m.state = 'windup'; m.t = 0;
  const dx = tx - m.pos.x, dz = tz - m.pos.z;
  m.yaw = Math.atan2(dx, dz); m.atkYaw = m.yaw;
  m.tel = m.boss ? MONSTER_RULES.bossTelegraph : MONSTER_RULES.telegraph;
  game.emit('telegraph', { boss: m.boss, monster: m });
  const rig = m.rig;
  if (rig.marker) {
    const mk = m.vis.stomp ? rig.marker.circle : rig.marker.sector;
    m.reach = m.vis.stomp || (m.radius + 1.7);
    mk.group.scale.set(m.reach, 1, m.reach); mk.group.rotation.y = m.yaw; mk.group.visible = true; mk.fill.scale.set(0.001, 0.001, 1);
    mk.fill.material.opacity = 0.55; mk.base.material.opacity = 0.22;
  }
  if (rig.sk) {
    play(rig, 'atk', { once: true, ts: Math.max(0.3, (rig.clipDur || 1) * 0.45 / m.tel), fade: 0.1, force: true });
    m.recDur = Math.max(0.5, (rig.clipDur || 1) / Math.max(0.3, (rig.clipDur || 1) * 0.45 / m.tel) - m.tel);
  } else m.recDur = 0.6;
  if (rig.charge) rig.charge.visible = true;
}

// true when a body (x, z, radius r) is inside the attack's sector or stomp circle
function inReach(m, x, z, r) {
  const dx = x - m.pos.x, dz = z - m.pos.z, d = Math.hypot(dx, dz);
  let ok = d <= m.reach + r * 0.5;
  if (ok && !m.vis.stomp) { // sector: 112 degrees plus a little slack
    let a = Math.atan2(dx, dz) - m.atkYaw; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    ok = a <= Math.PI * 0.31 + 0.17 || d < m.radius + r;
  }
  return ok;
}

function resolveAttack(m, hero, heroOk) {
  const rig = m.rig;
  if (rig.charge) rig.charge.visible = false;
  if (m.vis.ranged) {
    const tg = m.tgt;
    if (tg && tg.alive) fireOrb(m, tg.pos.x, tg.pos.z); else if (heroOk) fireOrb(m, hero.pos.x, hero.pos.z);
    return;
  }
  // the sector / stomp hits everyone inside it: the hero and the echoes
  if (heroOk && inReach(m, hero.pos.x, hero.pos.z, hero.radius || 0.6)) game.emit('heroHit', { dmg: m.atk, source: m });
  for (const a of allies) if (a.alive && a.rig && inReach(m, a.pos.x, a.pos.z, a.radius)) a.hurt(m.atk, m);
}

function simulate(m, dt, hero, heroOk) {
  m.moving = false;
  m.cd -= dt; m.hitT -= dt; m.flash -= dt;
  if (m.tauntT > 0) m.tauntT -= dt;
  if (m.tgt && (!m.tgt.alive || !m.tgt.rig)) { m.tgt = null; m.tauntT = 0; } // a downed, waiting or removed echo: back to the hero
  if (m.kx || m.kz) { tryMove(m, m.kx * dt, m.kz * dt); const f = Math.exp(-9 * dt); m.kx *= f; m.kz *= f; if (Math.abs(m.kx) + Math.abs(m.kz) < 0.05) m.kx = m.kz = 0; }
  const sp = m.cfg.speed * speedMul(m), hx = heroOk ? hero.pos.x : 0, hz = heroOk ? hero.pos.z : 0; // speedMul: Frost Glyph slow
  const dx = hx - m.pos.x, dz = hz - m.pos.z, d = Math.hypot(dx, dz); // the hero: sight aggro and leash
  // the target: an echo (m.tgt) or the hero
  const tg = m.tgt, tx = tg ? tg.pos.x : hx, tz = tg ? tg.pos.z : hz;
  const tdx = tg ? tx - m.pos.x : dx, tdz = tg ? tz - m.pos.z : dz, td = tg ? Math.hypot(tdx, tdz) : d;
  const hmx = m.pos.x - m.home.x, hmz = m.pos.z - m.home.z, dHome = Math.hypot(hmx, hmz);
  const interval = (m.boss ? MONSTER_RULES.bossInterval : MONSTER_RULES.attackInterval) * (m.vis.ranged ? 1.4 : 1);

  switch (m.state) {
    case 'idle': {
      if (heroOk && d <= m.cfg.aggro) { m.aggro = true; m.state = 'chase'; break; }
      if (m.aggro) { m.state = 'chase'; break; }
      if (m.wx !== null) {
        const left = moveToward(m, m.wx, m.wz, sp * 0.45, dt);
        m.wStuck += dt;
        if (left < 0.4 || m.wStuck > 6) { m.wx = null; m.wT = rnd(1, 3.5); }
      } else {
        m.wT -= dt;
        if (m.wT <= 0) {
          const wr = m.boss ? 3 : Math.min(m.zone ? m.zone.r * 0.6 : 5, 6), a = rnd(0, 6.283), r = rnd(1, wr);
          const x = m.home.x + Math.cos(a) * r, z = m.home.z + Math.sin(a) * r;
          if (!game.world?.blocked || !game.world.blocked(x, z, m.cr)) { m.wx = x; m.wz = z; m.wStuck = 0; } else m.wT = 0.5;
        }
      }
      break;
    }
    case 'chase': {
      if (!heroOk || (!m.trial && (dHome > MONSTER_RULES.leash || d > m.cfg.aggro * 2 + 6))) { toReturn(m); break; } // the trial boss never returns
      const hr = tg ? tg.radius : hero.radius || 0.6;
      if (m.vis.ranged) {
        if (m.cd <= 0 && td <= 10) { startWindup(m, tx, tz); break; }
        turn(m, Math.atan2(tdx, tdz), dt);
        if (td > 8) moveToward(m, tx, tz, sp, dt);
        else if (td < 5.5) { const k = sp * 0.7 * dt / (td || 1); tryMove(m, -tdx * k, -tdz * k); m.moving = true; m.mvSpeed = sp * 0.7; }
        else {
          m.strafeT -= dt; if (m.strafeT <= 0) { m.strafeT = rnd(1.5, 3); m.strafe = -m.strafe; }
          const k = sp * 0.35 * dt / (td || 1); tryMove(m, -tdz * k * m.strafe, tdx * k * m.strafe); m.moving = true; m.mvSpeed = sp * 0.35;
        }
      } else {
        const stop = m.vis.stomp ? m.vis.stomp - 0.5 : m.radius + hr + 1.0;
        if (td <= stop) {
          turn(m, Math.atan2(tdx, tdz), dt);
          if (m.cd <= 0) startWindup(m, tx, tz);
        } else moveToward(m, tx, tz, sp, dt);
      }
      break;
    }
    case 'windup': {
      m.t += dt;
      const k = Math.min(1, m.t / m.tel), mk = m.rig.marker && (m.vis.stomp ? m.rig.marker.circle : m.rig.marker.sector);
      if (mk) mk.fill.scale.set(Math.max(0.001, k), Math.max(0.001, k), 1);
      if (m.rig.charge) { m.rig.charge.scale.setScalar(0.1 + k * 0.9); }
      if (m.t >= m.tel) {
        resolveAttack(m, hero, heroOk);
        if (mk) { mk.fill.scale.set(1, 1, 1); mk.fill.material.opacity = 0.9; }
        m.state = 'recover'; m.t = 0; m.cd = Math.max(0.3, interval - m.tel);
      }
      break;
    }
    case 'recover': {
      m.t += dt;
      const mk = m.rig.marker && (m.vis.stomp ? m.rig.marker.circle : m.rig.marker.sector);
      if (mk) { const f = Math.max(0, 1 - m.t / 0.25); mk.fill.material.opacity = 0.9 * f; mk.base.material.opacity = 0.22 * f; if (f <= 0) mk.group.visible = false; }
      if (m.t >= m.recDur) m.state = m.aggro ? 'chase' : 'idle';
      break;
    }
    case 'return': {
      m.retT += dt;
      m.hp = Math.min(m.maxHp, m.hp + m.maxHp * MONSTER_RULES.returnRegen * dt);
      const left = moveToward(m, m.home.x, m.home.z, sp * 1.6, dt);
      if (left < 0.7 || m.retT > 10) {
        if (m.retT > 10) m.pos.set(m.home.x, m.pos.y, m.home.z);
        m.state = 'idle'; m.hp = m.maxHp; m.aggro = false; m.wx = null; m.wT = rnd(1, 3);
      }
      if (m.tag) updateHpBar(m);
      break;
    }
  }
}

/* ============================ allies (Rune Echoes) ============================ */

// game.allies.sync(specs): specs = [{ type, role, level, stats }] from echoes.js (once per second and on changes). Adds, removes and updates by type.
function syncAllies(specs) {
  specs = Array.isArray(specs) ? specs : [];
  for (let i = allies.length - 1; i >= 0; i--) if (!specs.some(s => s.type === allies[i].type)) removeAlly(i);
  specs.forEach((s, idx) => {
    if (!s?.stats) return;
    let a = allies.find(q => q.type === s.type), isNew = false;
    if (!a) { a = allyCache.get(s.type) || makeAlly(s.type); if (!a) return; allyCache.set(s.type, a); isNew = true; }
    a.role = s.role; a.level = s.level; a.stats = s.stats; a.slot = idx;
    const mh = Math.max(1, s.stats.maxHp || 1);
    if (isNew) { a.maxHp = mh; addAlly(a); }
    else if (mh !== a.maxHp) { const r = a.hp / a.maxHp; a.maxHp = mh; if (a.alive) a.hp = Math.max(1, mh * r); } // gear / level change: same HP share
  });
  allies.sort((p, q) => p.slot - q.slot);
  refreshT = 0; // rigs at once
}

function makeAlly(type) {
  const cfg = MONSTERS[type], vis = VIS[type]; if (!cfg || !vis) return null;
  const boss = cfg.kind === 'boss', sc = boss ? ECHO_LOOK.bossScale : 1;
  const obj = new THREE.Group(); obj.visible = false; obj.scale.setScalar(sc); scene.add(obj);
  const a = {
    id: nextId++, type, role: null, level: 1, obj, pos: obj.position, radius: vis.r * sc, hp: 1, maxHp: 1, alive: true, state: 'waiting', recoverT: 0,
    ally: true, cfg, vis, boss, poolKey: 'ally:' + type, tint: ECHO_LOOK.color, cr: Math.min(vis.r * sc * 0.7, 1.0), noRig: !usable(type),
    stats: null, tgt: null, act: null, slamNext: false, t: 0, cd: 0, slamT: 0, tauntT: 0, healT: 0, thinkT: 0, holdT: 0, stuckT: 0, slot: 0, want: false,
    yaw: 0, moving: false, mvSpeed: 0, hitT: 0, flash: 0, stopT: 0, deathT: 0, rig: null, tag: null,
  };
  a.hurt = (dmg, src) => hurtAlly(a, dmg, src);
  return a;
}

function addAlly(a) {
  const left = (downUntil[a.type] || 0) - game.time; // downed when it was sent away: the recovery time goes on (no revive by a re-call)
  delete downUntil[a.type];
  a.tgt = null; a.act = null; a.holdT = 0; a.stuckT = 0; a.hitT = a.flash = 0;
  a.cd = 0.5; a.slamT = (a.stats.slam?.every || 0) * 0.5; a.tauntT = 1; a.healT = 1; a.thinkT = Math.random() / ECHO_RULES.thinkHz;
  if (left > 0) { a.alive = false; a.hp = 0; a.state = 'downed'; a.recoverT = left; }
  else { a.alive = true; a.hp = a.maxHp; a.state = 'waiting'; a.recoverT = 0; }
  allies.push(a);
}

function removeAlly(i) {
  const a = allies[i];
  if (a.state === 'downed' && a.recoverT > 0) downUntil[a.type] = game.time + a.recoverT;
  if (a.rig) releaseRig(a);
  clearTargets(a); a.tgt = null; a.act = null;
  allies.splice(i, 1);
}

// A rig became free for a waiting echo: it appears next to the hero with a short glow.
function activateAlly(a) {
  const rig = a.rig = acquireRig(a);
  a.obj.add(rig.wrap); a.obj.visible = true;
  a.act = null; a.hitT = 0; a.flash = 0;
  if (a.state === 'waiting') a.state = 'follow';
  placeAlly(a);
}

// Next to the hero (its formation slot, else a free spot around the hero), with the appear glow.
function placeAlly(a) {
  const h = game.hero; if (!h?.pos) return;
  const ang = SLOT_ANG[a.slot % SLOT_ANG.length], f = ECHO_RULES.follow;
  let x = h.pos.x + Math.sin(allyHead + ang) * f, z = h.pos.z + Math.cos(allyHead + ang) * f;
  const w = game.world;
  for (let k = 0; k < 8 && w?.blocked?.(x, z, a.cr); k++) { const an = k * 0.785 + a.slot; x = h.pos.x + Math.sin(an) * 1.6; z = h.pos.z + Math.cos(an) * 1.6; }
  if (w?.blocked?.(x, z, a.cr)) { x = h.pos.x; z = h.pos.z; }
  a.pos.set(x, heightAt(x, z), z);
  a.yaw = allyHead + Math.PI; a.tgt = null; a.act = null; a.stuckT = 0;
  if (a.rig?.charge) a.rig.charge.visible = false;
  fxGlow(a.pos, 1.8, 0.5);
}

// game.allies.recallAll(): every echo that is up comes back next to the hero (also on travel and hero respawn).
function recallAll() {
  for (const a of allies) {
    if (a.state === 'downed') continue;
    clearTargets(a);
    if (a.rig) { placeAlly(a); a.state = 'follow'; }
  }
}

function clearTargets(a) { for (const m of active) if (m.tgt === a) { m.tgt = null; m.tauntT = 0; } }

// An echo hit a monster: the echo becomes its target when the current target is more than 2 m farther away (not while taunted).
function allyHitSwitch(m, a) {
  if (m.tgt === a || m.tauntT > 0 || !a.alive || !a.rig) return;
  const h = game.hero, cur = m.tgt ? m.tgt.pos : (h?.pos && h.alive !== false ? h.pos : null);
  const da = Math.hypot(a.pos.x - m.pos.x, a.pos.z - m.pos.z);
  if (!cur || da + 2 < Math.hypot(cur.x - m.pos.x, cur.z - m.pos.z)) m.tgt = a;
}

function hurtAlly(a, dmg, src) {
  if (!a.alive || !a.rig) return;
  const red = a.stats?.reduction || 0;
  a.hp -= Math.max(1, Math.round((+dmg || 0) * (1 - red / 100)));
  a.flash = 0.12; a.hitT = 0.3;
  if (a.hp <= 0) downAlly(a);
}

function downAlly(a) {
  a.hp = 0; a.alive = false; a.state = 'downed'; a.recoverT = ECHO_RULES.recover; a.deathT = 0; a.t = 0;
  a.act = null; a.tgt = null; a.moving = false;
  if (a.rig?.charge) a.rig.charge.visible = false;
  clearTargets(a);
  game.emit('echoDown', { type: a.type });
}

function reviveAlly(a) {
  a.alive = true; a.hp = a.maxHp; a.state = 'waiting'; a.holdT = 0; a.cd = 0.5;
  refreshT = 0; // a rig at once (when one is free): it appears next to the hero
  game.emit('echoBack', { type: a.type });
}

const heroSpeed = () => HERO.moveSpeed * (1 + (game.stats?.moveSpeed || 0) / 100);
const isMelee = a => a.role === 'melee' || a.role === 'tank' || a.role === 'boss';
const reachOf = (a, m) => a.stats.range + m.radius * (isMelee(a) ? 0.8 : 1);

// Target choice (thinkHz): the hero's last hit target (targetMemory s, within leash of the hero), else the current target while it
// still fights near the hero, else the nearest aggro monster within engageRadius of the hero, else none (follow).
const nearHero = (m, hx, hz, r2) => !!m && m.alive && !!m.rig && (m.pos.x - hx) ** 2 + (m.pos.z - hz) ** 2 <= r2;
function think(a, hero, heroOk) {
  if (!heroOk) { a.tgt = null; return; }
  const R = ECHO_RULES, L2 = R.leash * R.leash, hx = hero.pos.x, hz = hero.pos.z;
  if (game.time - lastHitT <= R.targetMemory && nearHero(lastHitM, hx, hz, L2)) { a.tgt = lastHitM; return; }
  if (nearHero(a.tgt, hx, hz, L2) && a.tgt.aggro && a.tgt.state !== 'return') return;
  let best = null, bd = R.engageRadius * R.engageRadius;
  for (const m of active) {
    if (!m.alive || !m.aggro || m.state === 'return') continue;
    const d2 = (m.pos.x - hx) ** 2 + (m.pos.z - hz) ** 2;
    if (d2 <= bd) { bd = d2; best = m; }
  }
  a.tgt = best;
}

function simAlly(a, dt, hero, heroOk) {
  const R = ECHO_RULES, st = a.stats;
  a.moving = false; a.hitT -= dt; a.flash -= dt; a.cd -= dt; a.slamT -= dt; a.tauntT -= dt; a.healT -= dt;
  const hx = hero.pos.x, hz = hero.pos.z, dh2 = (a.pos.x - hx) ** 2 + (a.pos.z - hz) ** 2;
  if (dh2 > R.teleport * R.teleport) { placeAlly(a); a.state = 'follow'; return; }
  if ((a.thinkT -= dt) <= 0) { a.thinkT += 1 / R.thinkHz; think(a, hero, heroOk); }
  if (a.tgt && !a.tgt.alive) a.tgt = null;
  if (a.role === 'healer' && st.heal && a.healT <= 0) { a.healT = st.heal.every; heal(a, hero, heroOk); }
  // attack in progress: stand, face the target, hit at the end of the windup
  if (a.act === 'windup') {
    a.t += dt; if (a.tgt) turn(a, Math.atan2(a.tgt.pos.x - a.pos.x, a.tgt.pos.z - a.pos.z), dt);
    if (a.t >= ALLY_TEL) { resolveAlly(a); a.act = 'recover'; a.t = 0; }
    return;
  }
  if (a.act === 'recover') { a.t += dt; if (a.t < ALLY_REC) return; a.act = null; }
  const sp = heroSpeed() * R.speedMult, ox = a.pos.x, oz = a.pos.z;
  let want = 0; // intended step, for the stuck check
  const m = a.tgt;
  if (m) {
    a.state = 'engage';
    const dx = m.pos.x - a.pos.x, dz = m.pos.z - a.pos.z, d = Math.hypot(dx, dz), reach = reachOf(a, m);
    if (d > reach) { const s = d > reach + 4 ? sp * R.sprintMult : sp; moveToward(a, m.pos.x, m.pos.z, s, dt); want = s * dt; }
    else if (!isMelee(a) && d < reach * 0.5) { const k = sp * 0.7 * dt / (d || 1); tryMove(a, -dx * k, -dz * k); a.moving = true; a.mvSpeed = sp * 0.7; turn(a, Math.atan2(dx, dz), dt); }
    else turn(a, Math.atan2(dx, dz), dt);
    if (d <= reach + 0.5) {
      if (a.role === 'boss' && st.slam && a.slamT <= 0) startAllyAtk(a, true);
      else if (a.cd <= 0) startAllyAtk(a, false);
    }
    if (a.role === 'tank' && st.taunt && a.tauntT <= 0 && d <= reach + 2) { a.tauntT = st.taunt.every; taunt(a); }
  } else {
    a.state = 'follow';
    const ang = SLOT_ANG[a.slot % SLOT_ANG.length];
    const sx = hx + Math.sin(allyHead + ang) * R.follow, sz = hz + Math.cos(allyHead + ang) * R.follow;
    const d = Math.hypot(sx - a.pos.x, sz - a.pos.z);
    if (d > 0.35) { const s = d > R.follow * 2 ? sp * R.sprintMult : Math.min(sp, 1.2 + d * 3); moveToward(a, sx, sz, s, dt); want = s * dt; }
    else turn(a, allyHead + Math.PI, dt, 4); // idle: face where the hero faces
  }
  // stuck behind a tree or a rock (moved less than a fifth of the step for 1.5 s) and away from the hero: appear next to the hero
  if (want > 0 && Math.abs(a.pos.x - ox) + Math.abs(a.pos.z - oz) < want * 0.2) a.stuckT += dt; else a.stuckT = 0;
  if (a.stuckT > 1.5 && dh2 > 25) { placeAlly(a); a.state = 'follow'; }
}

function startAllyAtk(a, slam) {
  a.act = 'windup'; a.t = 0; a.slamNext = slam;
  if (slam) a.slamT = a.stats.slam.every; else a.cd = a.stats.interval; // the slam comes on top of the normal hits (echoStats splits the DPS that way)
  const rig = a.rig;
  if (rig.sk) play(rig, 'atk', { once: true, ts: Math.max(0.3, (rig.clipDur || 1) * 0.45 / ALLY_TEL), fade: 0.1, force: true });
}

function resolveAlly(a) {
  const st = a.stats, m = a.tgt;
  if (a.slamNext) { // boss echo: hits every monster in the circle
    a.slamNext = false;
    const r = st.slam.radius;
    for (const q of active) if (q.alive && (q.pos.x - a.pos.x) ** 2 + (q.pos.z - a.pos.z) ** 2 <= (r + q.radius) ** 2) allyDeal(a, q, st.atk * st.slam.mult);
    fxRing(a.pos, r, 0.45);
    return;
  }
  if (!m || !m.alive) return;
  if (!isMelee(a)) { fireAllyOrb(a, m); return; }
  const reach = reachOf(a, m) + 0.8;
  if ((m.pos.x - a.pos.x) ** 2 + (m.pos.z - a.pos.z) ** 2 <= reach * reach) allyDeal(a, m, st.atk);
}

// Tank: monsters within taunt.radius target the tank for taunt.time s.
function taunt(a) {
  const tt = a.stats.taunt, r2 = tt.radius * tt.radius;
  for (const m of active) {
    if (!m.alive || m.state === 'return' || (m.pos.x - a.pos.x) ** 2 + (m.pos.z - a.pos.z) ** 2 > r2) continue;
    m.tgt = a; m.tauntT = tt.time;
    if (!m.aggro) { m.aggro = true; if (m.state === 'idle') m.state = 'chase'; }
  }
  fxRing(a.pos, tt.radius, 0.35);
}

// Healer: the hero below 90 % (combat.js adds 'echoHeal'), else the lowest echo below 70 %. heal.pct = % of the target's max HP.
function heal(a, hero, heroOk) {
  const H = a.stats.heal, maxHp = game.stats?.maxHp || 0;
  if (heroOk && maxHp && hero.hp < maxHp * 0.9) { game.emit('echoHeal', { amount: maxHp * H.pct / 100 }); fxGlow(hero.pos, 1.4, 0.6); return; }
  let low = null;
  for (const b of allies) if (b.alive && b.rig && b.hp < b.maxHp * 0.7 && (!low || b.hp / b.maxHp < low.hp / low.maxHp)) low = b;
  if (low) { low.hp = Math.min(low.maxHp, low.hp + low.maxHp * H.pct / 100); fxGlow(low.pos, 1.2, 0.6); }
}

function allyDeal(a, m, dmg) {
  if (!m.alive) return;
  const h = game.hero, inDom = domain.t > 0 && !!h?.pos && (a.pos.x - h.pos.x) ** 2 + (a.pos.z - h.pos.z) ** 2 <= domain.r * domain.r;
  dmg = Math.max(1, Math.round(dmg * echoFactor(inDom, domain.mult, m))); // Sovereign Domain and Dread Mark (1 when neither runs)
  m.hit(dmg, { source: 'echo', ally: a });
  echoNumber(m, dmg);
}

/* ---------------------------- echo skills: the hero-side skills that act on the echoes (called from combat.js SKILL_FX) ---------------------------- */

const domain = { t: 0, r: 6, mult: 1.3 }; // Sovereign Domain: the field follows the hero; echoes inside deal x mult
const upAllies = () => allies.filter(a => a.alive && a.rig && a.stats); // echoes that are up (drawn, not downed)
// Echo Command: every echo that is up strikes m once for its own hit (stats.atk) x mult. Returns the number of strikes.
function allyCommand(m, mult) {
  if (!m?.alive) return 0;
  let n = 0;
  for (const a of upAllies()) { if (!m.alive) break; allyDeal(a, m, a.stats.atk * mult); fxGlow(a.pos, 1.4, 0.4); n++; }
  if (n) fxRing(m.pos, 1.6, 0.4);
  return n;
}
// Echo Burst: the weakest echo (lowest HP share) explodes: dmg to every monster within radius of it (through allyDeal), then it is downed (the normal recovery time).
// Returns { x, z, hits } or null when no echo is up.
function allyBurst(radius, dmg) {
  let a = null;
  for (const q of upAllies()) if (!a || q.hp / q.maxHp < a.hp / a.maxHp) a = q;
  if (!a) return null;
  const out = { x: a.pos.x, z: a.pos.z, hits: 0 };
  for (const q of active) if (q.alive && (q.pos.x - out.x) ** 2 + (q.pos.z - out.z) ** 2 <= (radius + q.radius) ** 2) { allyDeal(a, q, dmg); out.hits++; }
  fxRing(a.pos, radius, 0.45);
  downAlly(a);
  return out;
}
// Shade Swap: the hero and an echo change places. Which echo: the one nearest to `near` ({x, z}, an enemy) or, with no enemy, the farthest from the hero. Returns the echo type or null.
function allySwap(near) {
  const h = game.hero; if (!h?.pos) return null;
  let best = null, bd = 0;
  for (const a of upAllies()) {
    const d = near ? -Math.hypot(a.pos.x - near.x, a.pos.z - near.z) : Math.hypot(a.pos.x - h.pos.x, a.pos.z - h.pos.z);
    if (!best || d > bd) { best = a; bd = d; }
  }
  if (!best) return null;
  const hx = h.pos.x, hz = h.pos.z;
  h.pos.x = best.pos.x; h.pos.z = best.pos.z; best.pos.x = hx; best.pos.z = hz;
  best.pos.y = heightAt(hx, hz); best.tgt = null; best.act = null; best.stuckT = 0;
  fxGlow(best.pos, 1.8, 0.5); fxRing(best.pos, 1.5, 0.35);
  return best.type;
}
// Rise Again: every downed echo is back at once (also the ones sent away while downed). One that is still showing its fall comes back when its body has gone.
function reviveAll() {
  let n = 0;
  for (const k of Object.keys(downUntil)) delete downUntil[k];
  for (const a of allies) {
    if (a.state !== 'downed') continue;
    n++;
    if (a.rig) a.recoverT = 0; else reviveAlly(a);
  }
  return n;
}
// Soul Harvest: every echo that is up heals `amount` HP (capped at its max).
function healAll(amount) {
  for (const a of upAllies()) { a.hp = Math.min(a.maxHp, a.hp + amount); fxGlow(a.pos, 1.2, 0.6); }
}
function setDomain(sec, radius, mult) { domain.t = sec; domain.r = radius; domain.mult = mult; }
// Dread Mark: m takes x mult from echoes for sec s, and the echoes pick it as their target.
function allyMark(m, sec, mult) {
  if (!applyStatus(m, 'mark', sec, mult)) return false;
  lastHitM = m; lastHitT = game.time;
  return true;
}

// Small echo damage numbers in ECHO_LOOK.color; only with the damage-number setting 'all' (echo hits never crit).
function echoNumber(m, dmg) {
  const dn = game.settings?.dmgNumbers;
  if (dn === 'off' || dn === 'crits' || dn === false || !game.layer || !game.camera) return;
  const s = toScreen(V.set(m.pos.x, m.pos.y + Math.max(0.8, (m.radius || 0.5) * 2) * 1.6, m.pos.z));
  if (!s.visible) return;
  showHit(game.layer, s.x + (Math.random() - 0.5) * 30, s.y, dmg);
  const el = game.layer.lastElementChild;
  if (el?.className === 'dmg') { el.style.color = ECHO_LOOK.color; el.style.fontSize = '13px'; }
}

function animateAlly(a, dt) {
  const rig = a.rig;
  rig.wrap.rotation.y = a.yaw;
  if (rig.sk) {
    const key = a.act ? 'atk' : a.hitT > 0 ? 'hit' : a.moving ? (a.mvSpeed > 3.2 ? 'run' : 'walk') : a.state === 'engage' ? 'combat' : 'idle';
    if (key !== 'atk') play(rig, key, { once: key === 'hit', ts: (key === 'run' || key === 'walk') ? THREE.MathUtils.clamp(a.mvSpeed / 3, 0.6, 1.6) : 1, fade: key === 'hit' ? 0.05 : 0.2 });
    rig.mixer.update(dt);
  } else {
    rig.phase += dt * (a.moving ? 1.7 : 0.7);
    rig.build.update(rig.phase);
    const w = a.act === 'windup' ? Math.min(1, a.t / ALLY_TEL) : 0, s = a.act === 'recover' ? Math.max(0, 1 - a.t / 0.3) : 0, wr = rig.wrap;
    if (a.vis.ranged) { wr.rotation.x = 0; wr.position.z = 0; wr.scale.setScalar(1 + 0.18 * w - 0.1 * s); }
    else { wr.rotation.x = -0.3 * w + 0.5 * s; wr.position.z = 0.8 * s - 0.15 * w; wr.scale.set(1 + 0.08 * w, 1 - 0.12 * w, 1 + 0.08 * w); }
  }
  if (rig.charge) { const on = a.act === 'windup'; rig.charge.visible = on; if (on) rig.charge.scale.setScalar(0.1 + 0.9 * Math.min(1, a.t / ALLY_TEL)); }
  setFlash(rig, Math.max(0, a.flash) / 0.12);
}

/* ---------------------------- echo effects (pooled: rings for slam / taunt, glows for appear / heal) ---------------------------- */

const rings = [], glows = [];
let ringGeo = null;
function fxSlot(list, make) {
  for (const f of list) if (f.t >= f.dur) return f;
  if (list.length < 6) { const f = make(); list.push(f); return f; }
  let o = list[0]; for (const f of list) if (f.t / f.dur > o.t / o.dur) o = f; // the oldest one
  return o;
}
function fxRing(pos, radius, dur) {
  const f = fxSlot(rings, () => {
    ringGeo ||= new THREE.RingGeometry(0.82, 1, 40);
    const mesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: ECHO_LOOK.color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = 4; mesh.visible = false; scene.add(mesh);
    return { obj: mesh, t: 1, dur: 1, size: 1, follow: null };
  });
  f.t = 0; f.dur = dur; f.size = radius; f.follow = null;
  f.obj.position.set(pos.x, heightAt(pos.x, pos.z) + 0.1, pos.z); f.obj.visible = true;
}
function fxGlow(pos, size, dur) {
  const f = fxSlot(glows, () => {
    const s = glowSprite(ECHO_LOOK.color, 1); s.visible = false; scene.add(s);
    return { obj: s, t: 1, dur: 1, size: 1, follow: null };
  });
  f.t = 0; f.dur = dur; f.size = size; f.follow = pos; f.obj.visible = true;
}
function updateFx(dt) {
  for (const f of rings) {
    if (f.t >= f.dur) continue;
    f.t += dt; const k = Math.min(1, f.t / f.dur);
    f.obj.scale.setScalar(f.size * (0.35 + 0.65 * k)); f.obj.material.opacity = 0.9 * (1 - k);
    if (k >= 1) f.obj.visible = false;
  }
  for (const f of glows) {
    if (f.t >= f.dur) continue;
    f.t += dt; const k = Math.min(1, f.t / f.dur), p = f.follow;
    f.obj.position.set(p.x, p.y + 0.8 + 0.6 * k, p.z);
    f.obj.scale.setScalar(f.size * (0.6 + 0.8 * k)); f.obj.material.opacity = 1 - k;
    if (k >= 1) f.obj.visible = false;
  }
}

/* ============================ Awakening Trial ============================ */

// 'trialStart' (echoes.js): one TRIAL boss about 7 m in front of the hero on free ground; aggro on the hero, no respawn, no leash return.
function startTrial() {
  const h = game.hero, type = TRIAL.base, vis = VIS[type], cfg = MONSTERS[type];
  if (trialM) return;
  if (!h?.pos || !vis || !cfg || !usable(type)) { game.emit('trialEnd', { won: false }); return; }
  const cr = Math.min(vis.r * 0.7, 1.0), w = game.world, f = h.facing || 0;
  let x = h.pos.x, z = h.pos.z, found = false;
  for (const da of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
    for (const r of [7, 5.5, 8.5]) {
      const nx = h.pos.x - Math.sin(f + da) * r, nz = h.pos.z - Math.cos(f + da) * r; // facing 0 = -z
      if (!w?.blocked?.(nx, nz, cr)) { x = nx; z = nz; found = true; break; }
    }
    if (found) break;
  }
  const m = addMonster(type, null, { x, z });
  m.trial = true; m.poolKey = 'trial'; m.tint = TRIAL_TINT; m.name = TRIAL.name; m.level = TRIAL.level;
  m.maxHp = Math.round(monsterHp(TRIAL.level, cfg.hp) * TRIAL.hpMult); m.hp = m.maxHp;
  m.atk = Math.round(monsterAtk(TRIAL.level, cfg.atk) * TRIAL.atkMult);
  m.aggro = true; m.state = 'chase'; m.respT = Infinity; m.cd = 1.5;
  m.yaw = Math.atan2(h.pos.x - x, h.pos.z - z);
  trialM = m; refreshT = 0;
}

// Hero death, 'travel' or the hero farther than TRIAL.failDist: the boss is removed.
function failTrial() {
  const m = trialM; if (!m) return;
  trialM = null;
  m.alive = false; m.aggro = false; m.state = 'dead'; m.tgt = null;
  if (m.rig) { releaseRig(m); const i = active.indexOf(m); if (i >= 0) active.splice(i, 1); }
  dropMonster(m);
  game.emit('trialEnd', { won: false });
}

/* ============================ frame update ============================ */

// Rig budget (ECHO_RULES.maxRigs for monsters + echoes). Priority 1: monsters that are dying, in a fight (aggro, the trial boss)
// or within viewRadius of the hero, nearest first. Priority 2: echoes (no free rig = 'waiting'). Priority 3: the other monsters
// within activeRadius, nearest first. +3 m hysteresis for a monster that has a rig; an echo that lost its rig waits 1 s.
// So an echo never takes the rig of a visible or fighting monster. With no echoes: the nearest monsters, fighting and dying ones first.
const byPri = (a, b) => (a.pri - b.pri) || (a.d2 - b.d2);
function refreshActive(rx, rz) {
  const R = MONSTER_RULES.activeRadius, VR = ECHO_RULES.viewRadius, N = ECHO_RULES.maxRigs;
  cand.length = 0;
  for (const m of all) {
    if (m.state === 'dead' && !m.rig) continue;
    const dx = m.pos.x - rx, dz = m.pos.z - rz, lim = m.rig ? R + 3 : R, vr = m.rig ? VR + 3 : VR;
    m.d2 = dx * dx + dz * dz;
    if (m.d2 > lim * lim) continue;
    m.pri = m.state === 'dead' || m.aggro || m.trial || m.d2 <= vr * vr ? 1 : 3;
    cand.push(m);
  }
  cand.sort(byPri);
  let used = 0, i = 0;
  for (; i < cand.length && cand[i].pri === 1; i++) if (used < N) { cand[i].stamp = frame; used++; }
  for (const a of allies) {
    a.want = false;
    if (a.noRig || (!a.rig && (a.state === 'downed' || a.holdT > 0))) continue;
    if (used < N) { a.want = true; used++; }
  }
  for (; i < cand.length && used < N; i++, used++) cand[i].stamp = frame;
  for (let k = active.length - 1; k >= 0; k--) if (active[k].stamp !== frame) { deactivate(active[k]); active.splice(k, 1); }
  for (const a of allies) {
    if (a.want && !a.rig) activateAlly(a);
    else if (!a.want && a.rig) { // squeezed out: not drawn, not simulated until a rig frees
      releaseRig(a); clearTargets(a); a.tgt = null; a.act = null; a.holdT = 1;
      if (a.state !== 'downed') a.state = 'waiting';
    }
  }
  for (const m of cand) if (m.stamp === frame && !m.rig) { activate(m); active.push(m); }
  // echo outlines only at the High preset (perf: about 13 draw calls per echo on Low / Medium)
  const ol = game.gfx?.level === 'high';
  for (const a of allies) if (a.rig && a.rig.olOn !== ol && a.state !== 'downed') { for (const o of a.rig.outlines) o.visible = ol; a.rig.olOn = ol; }
}

export function update(dt, t) {
  const t0 = TEST ? performance.now() : 0;
  frame++;
  const hero = game.hero, heroOk = !!(hero && hero.alive !== false && hero.pos) && !(TEST && PASSIVE);
  // echoes come back next to the hero after a respawn and after travel
  if (hero) { const al = hero.alive !== false; if (al && !heroWasAlive) recallAll(); heroWasAlive = al; }
  if (travelT > 0 && (travelT -= dt) <= 0) recallAll();
  // the trial fails when the hero dies, travels or goes too far (checked here, not inside an event, so no list changes mid-loop)
  if (trialM && trialM.alive && (trialQuit || !heroOk || (trialM.pos.x - hero.pos.x) ** 2 + (trialM.pos.z - hero.pos.z) ** 2 > TRIAL.failDist * TRIAL.failDist)) failTrial();
  trialQuit = false;
  // respawn and boss timers (all monsters, cheap)
  if (domain.t > 0) domain.t = Math.max(0, domain.t - dt);
  for (const m of all) {
    if (m.slowT > 0 || m.rootT > 0 || m.markT > 0) tickStatus(m, dt); // statuses of the new skills run on game time, in sight or not
    if (m.state !== 'dead' || m.trial) continue;
    m.respT -= dt;
    if (m.boss) game.bossTimers[m.type] = Math.max(0, m.respT);
    if (m.respT <= 0 && !m.rig) {
      if (!m.boss && heroOk && Math.hypot(hero.pos.x - m.home.x, hero.pos.z - m.home.z) < MONSTER_RULES.respawnGuard) { m.respT = 2; continue; }
      spawnAt(m);
      if (m.boss) { game.bossTimers[m.type] = 0; game.emit('bossSpawn', { type: m.type }); }
    }
  }
  refreshT -= dt;
  if (refreshT <= 0) { refreshT = 0.25; refreshActive(hero?.pos ? hero.pos.x : 0, hero?.pos ? hero.pos.z : 0); }

  let bossFight = false;
  for (const m of active) {
    if (m.state === 'dead') { updateDeath(m, dt); continue; }
    if (m.stopT > 0) m.stopT -= dt; // hit-stop: movement, AI timers and animation pause
    else simulate(m, dt, hero, heroOk);
    if (m.boss && m.aggro && heroOk && m.state !== 'return') bossFight = true;
  }
  game.inBossFight = bossFight;

  // echoes
  if (allies.length && hero?.pos) {
    allyHead += Math.atan2(Math.sin(hero.facing - allyHead), Math.cos(hero.facing - allyHead)) * (1 - Math.exp(-2.5 * dt)); // smoothed heading for the formation
    for (const a of allies) {
      if (a.holdT > 0) a.holdT -= dt;
      if (a.state === 'downed') {
        if (a.recoverT > 0) a.recoverT = Math.max(0, a.recoverT - dt);
        if (a.rig) updateDeath(a, dt);
        else if (a.recoverT <= 0) reviveAlly(a);
        continue;
      }
      if (a.rig && a.stats) simAlly(a, dt, hero, heroOk);
    }
  }

  // push apart (monsters, echoes and the hero)
  bodies.length = 0;
  for (const m of active) if (m.state !== 'dead') bodies.push(m);
  for (const a of allies) if (a.alive && a.rig) bodies.push(a);
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    for (let j = i + 1; j < bodies.length; j++) {
      const b = bodies[j];
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, min = (a.radius + b.radius) * 0.85, d2 = dx * dx + dz * dz;
      if (d2 < min * min) {
        const d = Math.sqrt(d2) || 0.01, p = (min - d) * 0.5, nx = d2 < 1e-6 ? 1 : dx / d, nz = d2 < 1e-6 ? 0 : dz / d;
        tryMove(a, -nx * p, -nz * p); tryMove(b, nx * p, nz * p);
      }
    }
    if (heroOk) {
      const dx = a.pos.x - hero.pos.x, dz = a.pos.z - hero.pos.z, min = a.radius * 0.7 + (hero.radius || 0.6), d2 = dx * dx + dz * dz;
      if (d2 < min * min) { const d = Math.sqrt(d2) || 0.01; tryMove(a, dx / d * (min - d), dz / d * (min - d)); }
    }
  }

  for (const m of active) {
    m.pos.y = heightAt(m.pos.x, m.pos.z);
    animate(m, m.stopT > 0 ? 0 : dt, t, hero, heroOk);
  }
  for (const a of allies) if (a.alive && a.rig) { a.pos.y = heightAt(a.pos.x, a.pos.z); animateAlly(a, dt); }
  updateOrbs(dt, t, hero, heroOk);
  updateFx(dt);
  updateTags();
  if (TEST) { perf.last = performance.now() - t0; perf.sum += perf.last; perf.n++; if (perf.n > 300) { perf.sum = perf.last; perf.n = 1; } }
}

function updateDeath(m, dt) {
  const rig = m.rig; m.deathT += dt;
  const total = rig.sk ? (rig.clipDeath || 1.6) + DEATH_FADE : 0.4 + DEATH_FADE;
  if (rig.sk) { if (rig.cur !== 'death') { play(rig, 'death', { once: true, fade: 0.1 }); rig.clipDeath = rig.clipDur * 0.9; } rig.mixer.update(dt); }
  const fadeStart = total - DEATH_FADE;
  if (!rig.sk) {
    const k = Math.min(1, m.deathT / 0.4), e = 1 - Math.pow(1 - k, 3);
    rig.wrap.scale.set(1 + 0.4 * e, 1 - 0.85 * e, 1 + 0.4 * e);
  }
  if (rig.aura) rig.aura.visible = false;
  if (m.deathT >= fadeStart) {
    const f = Math.min(1, (m.deathT - fadeStart) / DEATH_FADE);
    if (!rig.fading) {
      rig.fading = true;
      for (const o of rig.outlines) o.visible = false;
      for (const s of rig.sprites) s.visible = false;
      for (const e of rig.mats) { e.m.transparent = true; e.m.needsUpdate = true; }
    }
    for (const e of rig.mats) e.m.opacity = e.op * (1 - f);
    if (rig.sk) rig.wrap.position.y = -0.4 * f;
  }
  if (m.deathT >= total) { rig.fading = false; releaseRig(m); const i = active.indexOf(m); if (i >= 0) active.splice(i, 1); if (m.trial) dropMonster(m); }
}

function desiredAnim(m, rig) {
  if (m.hitT > 0 && m.state !== 'windup' && m.state !== 'recover') return 'hit';
  if (m.state === 'windup' || m.state === 'recover') return 'atk';
  if (m.moving) return (m.state === 'chase' || m.state === 'return') ? 'run' : 'walk';
  return m.aggro ? 'combat' : 'idle';
}

function animate(m, dt, t, hero, heroOk) {
  const rig = m.rig; if (!rig) return;
  rig.wrap.rotation.y = m.yaw;
  if (rig.sk) {
    const key = desiredAnim(m, rig);
    if (key !== 'atk') play(rig, key, { once: key === 'hit', ts: (key === 'run' || key === 'walk') ? THREE.MathUtils.clamp(m.mvSpeed / 3, 0.6, 1.6) : 1, fade: key === 'hit' ? 0.05 : 0.2 });
    rig.mixer.update(dt);
    if (rig.aura) { rig.aura.rotation.z = t * 0.25; rig.aura.material.opacity = 0.8 + Math.sin(t * 2.2) * 0.2; }
  } else {
    rig.phase += dt * (m.moving ? 1.7 : 0.7);
    rig.build.update(rig.phase);
    let w = 0, s = 0;
    if (m.state === 'windup') w = Math.min(1, m.t / m.tel);
    else if (m.state === 'recover') s = Math.max(0, 1 - m.t / 0.3);
    const wr = rig.wrap;
    if (m.vis.ranged) { wr.rotation.x = 0; wr.position.z = 0; wr.scale.setScalar(1 + 0.18 * w - 0.1 * s); }
    else { wr.rotation.x = -0.3 * w + 0.5 * s; wr.position.z = 0.8 * s - 0.15 * w; wr.scale.set(1 + 0.08 * w, 1 - 0.12 * w, 1 + 0.08 * w); }
  }
  setFlash(rig, Math.max(0, m.flash) / 0.12);
}

function updateTags() {
  for (const m of active) {
    const tg = m.tag; if (!tg) continue;
    if (m.state === 'dead') { m.svis = false; continue; }
    V.set(m.pos.x, m.pos.y + m.vis.tagY, m.pos.z);
    const s = toScreen(V); m.sx = s.x; m.sy = s.y; m.svis = s.visible;
  }
  for (const m of active) {
    const tg = m.tag; if (!tg) continue;
    // keep tags off the top HUD row: the boss tag is pushed down, normal tags there are hidden
    const underHud = !m.boss && m.sy < 90;
    if (!m.svis || underHud) { if (tg.shown) { tg.el.style.display = 'none'; tg.shown = false; } continue; }
    if (!tg.shown) { tg.el.style.display = 'block'; tg.shown = true; tg.px = -999; }
    updateHpBar(m);
    const sy = m.boss ? Math.max(m.sy, 112) : m.sy;
    if (Math.abs(tg.px - m.sx) > 0.4 || Math.abs(tg.py - sy) > 0.4) {
      tg.px = m.sx; tg.py = sy;
      tg.el.style.transform = `translate(${m.sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-100%)`;
    }
  }
}
