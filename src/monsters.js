// Monsters: spawning, pooling, AI, telegraphed attacks, projectiles, tags, death and respawn.
// Contract: src/CONTRACT.md (game.monsters, 'kill', 'heroHit', 'bossSpawn', 'bossDeath', game.bossTimers, game.inBossFight).
import * as THREE from 'three';
import { MONSTERS, MONSTER_RULES, monsterHp, monsterAtk, monsterXp } from './config.js';
import { toScreen } from './fx/project.js';
import { glowSprite } from './fx/toon.js';
import { puffcap, burrbit, mossback, barkling, gloomwisp } from './monsters/builders.js';
import { loadSkeletons, createSkeletonRig, hasSkeleton } from './monsters/skeletons.js';

const Q = new URLSearchParams(location.search);
const TEST = Q.has('montest'), PASSIVE = Q.has('passive');
const ORB_LIFE = 3.5, MAX_ORBS = 24;
const DEATH_FADE = 0.9;

// Per-type look and combat shape. r = body radius, tagY = name tag height, stomp = boss circle radius, orb = ranged projectile colour.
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

let game, scene, heightAt = () => 0;
let all = [], active = [], cand = [];
const pools = {}, tagFree = [];
const orbs = [], orbFree = [];
let nextId = 1, refreshT = 0, frame = 0, tagLayerReady = false;
const perf = { sum: 0, n: 0, last: 0 };
const V = new THREE.Vector3();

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
  await loadSkeletons([...types]);

  for (const z of zones) {
    const list = (z.types || []).filter(t => MONSTERS[t] && VIS[t] && (!VIS[t].sk || hasSkeleton(t)));
    if (!list.length) continue;
    const n = z.count || rint(3, 5);
    for (let i = 0; i < n; i++) addMonster(i < list.length ? list[i] : list[rint(0, list.length - 1)], z, null);
  }
  for (const [type, spot] of Object.entries(bosses || {})) {
    if (!MONSTERS[type] || !VIS[type] || (VIS[type].sk && !hasSkeleton(type))) continue;
    game.bossTimers[type] = 0;
    addMonster(type, null, spot);
  }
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
    cfg, vis, zone, spot, home: { x: 0, z: 0 }, cr: Math.min(vis.r * 0.7, 1.0),
    state: 'idle', t: 0, cd: 0, yaw: Math.random() * 6.28, moving: false, mvSpeed: 0, wx: null, wz: 0, wT: rnd(0.5, 3), wStuck: 0,
    kx: 0, kz: 0, stopT: 0, hitT: 0, flash: 0, deathT: 0, respT: 0, recDur: 0.6, strafe: Math.random() < 0.5 ? 1 : -1, strafeT: 0, retT: 0, lastHit: -99,
    rig: null, tag: null, d2: 0, sx: 0, sy: 0, svis: false, atkYaw: 0, anim: null,
  };
  m.hit = (dmg, opts) => hitMonster(m, dmg, opts);
  spawnAt(m);
  all.push(m);
  return m;
}

function spawnAt(m) {
  const cfg = m.cfg;
  m.level = lvl(cfg);
  m.maxHp = monsterHp(m.level, cfg.hp); m.hp = m.maxHp;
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
  m.kx = m.kz = 0; m.stopT = m.hitT = m.flash = m.deathT = 0; m.retT = 0;
  if (m.tag) refreshTagText(m);
}

function hitMonster(m, dmg, opts) {
  if (!m.alive) return;
  dmg = +dmg || 0; opts = opts || {};
  m.hp -= dmg; m.flash = 0.12; m.hitT = 0.35; m.lastHit = game.time;
  const h = game.hero;
  if (!m.aggro && h && h.alive !== false && h.pos && m.state !== 'return') { m.aggro = true; if (m.state === 'idle') m.state = 'chase'; }
  if (m.hp <= 0) { die(m); return; }
  if (!m.boss && h?.pos) {
    const dx = m.pos.x - h.pos.x, dz = m.pos.z - h.pos.z, d = Math.hypot(dx, dz) || 1, k = opts.crit ? 6 : 4;
    m.kx = dx / d * k; m.kz = dz / d * k;
  }
  if (m.tag) updateHpBar(m);
}

function die(m) {
  m.hp = 0; m.alive = false; m.aggro = false; m.state = 'dead'; m.deathT = 0; m.t = 0;
  m.respT = m.boss ? m.cfg.respawn : MONSTER_RULES.respawn;
  if (m.boss) game.bossTimers[m.type] = m.respT;
  if (m.tag) m.tag.el.style.display = 'none';
  if (m.rig?.marker) hideMarkers(m.rig);
  game.emit('kill', { monster: m, xp: monsterXp(m.level, m.boss) });
  if (m.boss) game.emit('bossDeath', { type: m.type });
}

/* ============================ rigs (pooled visuals) ============================ */

function acquireRig(m) {
  const pool = pools[m.type] || (pools[m.type] = []);
  const rig = pool.pop() || makeRig(m);
  rig.phase = Math.random() * 6; rig.cur = null; rig.flashOn = false;
  return rig;
}

function makeRig(m) {
  const vis = m.vis, wrap = new THREE.Group(); wrap.rotation.order = 'YXZ';
  const rig = { type: m.type, atkClip: vis.atk, fading: false, wrap, sk: !!vis.sk, build: null, mixer: null, clips: null, actions: {}, curAct: null, cur: null, phase: 0, mats: [], toon: [], outlines: [], sprites: [], marker: null, charge: null, aura: null, flashOn: false, pose: { windup: 0, strike: 0 } };
  if (vis.sk) {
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
  if (vis.stomp) rig.marker = { circle: makeMarker(false), sector: null };
  else if (!vis.ranged) rig.marker = { sector: makeMarker(true), circle: null };
  if (vis.ranged) { rig.charge = glowSprite(vis.orb, 0.1); rig.charge.position.set(0, 1.5, 0.6); rig.charge.visible = false; wrap.add(rig.charge); }
  return rig;
}

function releaseRig(m) {
  const rig = m.rig; if (!rig) return;
  m.obj.remove(rig.wrap); if (rig.marker) { hideMarkers(rig); for (const k of ['circle', 'sector']) if (rig.marker[k]) m.obj.remove(rig.marker[k].group); }
  // reset visual state
  rig.fading = false; rig.wrap.scale.set(1, 1, 1); rig.wrap.position.set(0, 0, 0); rig.wrap.rotation.x = 0;
  for (const e of rig.mats) { e.m.transparent = e.tr; e.m.opacity = e.op; e.m.needsUpdate = true; }
  for (const o of rig.outlines) o.visible = true;
  for (const s of rig.sprites) s.visible = true;
  if (rig.aura) rig.aura.visible = true;
  if (rig.charge) rig.charge.visible = false;
  setFlash(rig, 0);
  if (rig.curAct) { rig.curAct.stop(); rig.curAct = null; } rig.cur = null;
  if (rig.mixer) rig.mixer.stopAllAction();
  (pools[m.type] || (pools[m.type] = [])).push(rig);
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
    m.aggro = false; m.state = 'idle'; m.hp = m.maxHp; m.wx = null; m.kx = m.kz = 0;
    m.pos.set(m.home.x, heightAt(m.home.x, m.home.z), m.home.z);
  }
  releaseRig(m);
}

function play(rig, key, { once = false, ts = 1, fade = 0.2, force = false } = {}) {
  if (!rig.mixer) return;
  const name = key === 'atk' ? rig.atkClip : CLIP[key];
  if (rig.cur === key && !force) { if (rig.curAct) rig.curAct.timeScale = ts; return; }
  const clip = THREE.AnimationClip.findByName(rig.clips, name); if (!clip) return;
  const a = rig.actions[name] || (rig.actions[name] = rig.mixer.clipAction(clip));
  a.reset(); a.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); a.clampWhenFinished = once; a.timeScale = ts;
  if (rig.curAct && rig.curAct !== a) a.crossFadeFrom(rig.curAct, fade, false);
  a.play(); rig.curAct = a; rig.cur = key;
  rig.clipDur = clip.duration;
}

function setFlash(rig, v) {
  const on = v > 0; if (!on && !rig.flashOn) return;
  for (const t of rig.toon) t.emissive.setScalar(v * 0.9);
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

function fireOrb(m, tx, tz) {
  let o = orbFree.pop();
  if (!o) {
    if (orbs.length >= MAX_ORBS) return;
    const group = new THREE.Group();
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const glow = glowSprite(0xa77bff, 1.3); group.add(core, glow);
    scene.add(group); o = { group, glow, x: 0, z: 0, dx: 0, dz: 0, life: 0, dmg: 0, src: null, on: false }; orbs.push(o);
  }
  const dx = tx - m.pos.x, dz = tz - m.pos.z, d = Math.hypot(dx, dz) || 1;
  o.x = m.pos.x + dx / d * 0.7; o.z = m.pos.z + dz / d * 0.7; o.dx = dx / d * MONSTER_RULES.orbSpeed; o.dz = dz / d * MONSTER_RULES.orbSpeed;
  o.life = ORB_LIFE; o.src = m; o.dmg = monsterAtk(m.level, m.cfg.atk); o.on = true;
  o.glow.material.color.set(m.vis.orb); o.group.visible = true;
  o.group.position.set(o.x, heightAt(o.x, o.z) + 1.0, o.z);
}
function updateOrbs(dt, t, hero, heroOk) {
  for (const o of orbs) {
    if (!o.on) continue;
    o.x += o.dx * dt; o.z += o.dz * dt; o.life -= dt;
    o.group.position.set(o.x, heightAt(o.x, o.z) + 1.0, o.z);
    o.glow.scale.setScalar(1.3 + Math.sin(t * 14) * 0.15);
    let hit = false;
    if (heroOk) { const dx = hero.pos.x - o.x, dz = hero.pos.z - o.z; hit = dx * dx + dz * dz < (0.4 + (hero.radius || 0.6)) * (0.4 + (hero.radius || 0.6)); }
    if (hit) game.emit('heroHit', { dmg: o.dmg, source: o.src });
    if (hit || o.life <= 0) { o.on = false; o.group.visible = false; orbFree.push(o); }
  }
}

/* ============================ movement helpers ============================ */

function tryMove(m, dx, dz) {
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
  const step = Math.min(sp * dt, d);
  tryMove(m, dx / d * step, dz / d * step);
  m.moving = true; m.mvSpeed = sp;
  if (face) turn(m, Math.atan2(dx, dz), dt);
  return d - step;
}

/* ============================ AI ============================ */

function toReturn(m) { m.aggro = false; m.state = 'return'; m.retT = 0; m.wx = null; if (m.rig) hideMarkers(m.rig); }

function startWindup(m, hero) {
  m.state = 'windup'; m.t = 0;
  const dx = hero.pos.x - m.pos.x, dz = hero.pos.z - m.pos.z;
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

function resolveAttack(m, hero, heroOk) {
  const rig = m.rig;
  if (rig.charge) rig.charge.visible = false;
  if (m.vis.ranged) { if (heroOk) fireOrb(m, hero.pos.x, hero.pos.z); return; }
  if (!heroOk) return;
  const dx = hero.pos.x - m.pos.x, dz = hero.pos.z - m.pos.z, d = Math.hypot(dx, dz);
  let ok = d <= m.reach + (hero.radius || 0.6) * 0.5;
  if (ok && !m.vis.stomp) { // sector: 112 degrees plus a little slack
    let a = Math.atan2(dx, dz) - m.atkYaw; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    ok = a <= Math.PI * 0.31 + 0.17 || d < m.radius + (hero.radius || 0.6);
  }
  if (ok) game.emit('heroHit', { dmg: monsterAtk(m.level, m.cfg.atk), source: m });
}

function simulate(m, dt, hero, heroOk) {
  m.moving = false;
  m.cd -= dt; m.hitT -= dt; m.flash -= dt;
  if (m.kx || m.kz) { tryMove(m, m.kx * dt, m.kz * dt); const f = Math.exp(-9 * dt); m.kx *= f; m.kz *= f; if (Math.abs(m.kx) + Math.abs(m.kz) < 0.05) m.kx = m.kz = 0; }
  const sp = m.cfg.speed, hx = heroOk ? hero.pos.x : 0, hz = heroOk ? hero.pos.z : 0;
  const dx = hx - m.pos.x, dz = hz - m.pos.z, d = Math.hypot(dx, dz);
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
      if (!heroOk || dHome > MONSTER_RULES.leash || d > m.cfg.aggro * 2 + 6) { toReturn(m); break; }
      const hr = hero.radius || 0.6;
      if (m.vis.ranged) {
        if (m.cd <= 0 && d <= 10) { startWindup(m, hero); break; }
        turn(m, Math.atan2(dx, dz), dt);
        if (d > 8) moveToward(m, hx, hz, sp, dt);
        else if (d < 5.5) { const k = sp * 0.7 * dt / (d || 1); tryMove(m, -dx * k, -dz * k); m.moving = true; m.mvSpeed = sp * 0.7; }
        else {
          m.strafeT -= dt; if (m.strafeT <= 0) { m.strafeT = rnd(1.5, 3); m.strafe = -m.strafe; }
          const k = sp * 0.35 * dt / (d || 1); tryMove(m, -dz * k * m.strafe, dx * k * m.strafe); m.moving = true; m.mvSpeed = sp * 0.35;
        }
      } else {
        const stop = m.vis.stomp ? m.vis.stomp - 0.5 : m.radius + hr + 1.0;
        if (d <= stop) {
          turn(m, Math.atan2(dx, dz), dt);
          if (m.cd <= 0) startWindup(m, hero);
        } else moveToward(m, hx, hz, sp, dt);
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

/* ============================ frame update ============================ */

function refreshActive(rx, rz) {
  const R = MONSTER_RULES.activeRadius;
  cand.length = 0;
  for (const m of all) {
    if (m.state === 'dead' && !m.rig) continue;
    const dx = m.pos.x - rx, dz = m.pos.z - rz, lim = m.rig ? R + 3 : R;
    m.d2 = dx * dx + dz * dz;
    if (m.d2 <= lim * lim) cand.push(m);
  }
  cand.sort((a, b) => a.d2 - b.d2);
  const keep = Math.min(cand.length, MONSTER_RULES.maxActive);
  for (let i = 0; i < keep; i++) cand[i].stamp = frame;
  for (let i = active.length - 1; i >= 0; i--) if (active[i].stamp !== frame) { deactivate(active[i]); active.splice(i, 1); }
  for (let i = 0; i < keep; i++) if (!cand[i].rig) { activate(cand[i]); active.push(cand[i]); }
}

export function update(dt, t) {
  const t0 = TEST ? performance.now() : 0;
  frame++;
  const hero = game.hero, heroOk = !!(hero && hero.alive !== false && hero.pos) && !(TEST && PASSIVE);
  // respawn and boss timers (all monsters, cheap)
  for (const m of all) {
    if (m.state !== 'dead') continue;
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

  // push apart (monsters and the hero)
  for (let i = 0; i < active.length; i++) {
    const a = active[i]; if (a.state === 'dead') continue;
    for (let j = i + 1; j < active.length; j++) {
      const b = active[j]; if (b.state === 'dead') continue;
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
  updateOrbs(dt, t, hero, heroOk);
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
  if (m.deathT >= total) { rig.fading = false; releaseRig(m); const i = active.indexOf(m); if (i >= 0) active.splice(i, 1); }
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
