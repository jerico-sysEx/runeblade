// Hero: model from HERO_MODELS (config.js; default HERO_MODEL_DEFAULT = Switchleap 3 Mixamo, fallback the "Crimson Edge" knight, concept B). Movement, animation state machine, blade rune glow, dust, blob shadow.
// Contract: game.hero (see CONTRACT.md). Talks to other modules only through game; every other module is optional.
import * as THREE from 'three';
import { HERO, COMBAT_RULES, UPGRADE_VALUES, HERO_MODELS, HERO_MODEL_DEFAULT, HERO_MODEL_FALLBACK, EQUIPMENT_MODELS, ITEM_VISUALS, HAND_POSES } from './config.js';
import { loadModel } from './fx/load.js';
import { toonify, setVisible, glowSprite, glowTexture } from './fx/toon.js';
import { findNode } from './hero/nodes.js';
import { createEquipment } from './hero/equipment.js';
import { createHandPoses } from './hero/handpose.js';
import { createOffhandIk } from './hero/ik.js';
import { resolveGear, handStates, ikWanted, ikWindowsFor, clipScale, holdStep } from './hero/rules.js';

const RUNE = 0xff3a22, RUNE2 = 0xffc23d, OUTLINE = 0x08060a; // concept B
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// Recolor recipe of concept B, per palette cell of knight_texture.png (8 x 3 cells of gradients + a gray strip).
const CLS = {};
const setCls = (n, cells) => cells.forEach(c => { CLS[c] = n; });
setCls('skin', [0, 1]); setCls('dark', [2]); setCls('steel', [3, 4, 7, 10, 11, 15]); setCls('red', [8, 18]);
setCls('white', [9, 16]); setCls('leather', [5, 6, 13, 19]); setCls('gold', [12]); setCls('taupe', [14, 17, 20, 21]); setCls('gray', [22, 23, 24]);
const RECOLOR = {
  steel: { h: 255, s: 0.07, lm: 0.6, la: 0.03 }, dark: { h: 350, s: 0.1, lm: 0.7 }, red: { h: 352, s: 0.82, lm: 0.95 },
  white: { h: 350, s: 0.06, lm: 0.45 }, leather: { h: 355, s: 0.25, lm: 0.42 }, gold: { h: 44, s: 0.85, lm: 1.0 },
  taupe: { h: 350, s: 0.07, lm: 0.46 },
};
function rgb2hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
  if (mx !== mn) {
    const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60;
  }
  return [h, s, l];
}
function hsl2rgb(h, s, l) {
  h = ((h % 360) + 360) % 360 / 360;
  const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  return [f(p, q, h + 1 / 3) * 255, f(p, q, h) * 255, f(p, q, h - 1 / 3) * 255];
}
// Same per-cell recolor as concepts/hero.js recolorCells (the shared recolorTexture has no pixel position, so the cell cannot be found there).
function recolorAtlas(tex) {
  const img = tex.image, w = img.width, hgt = img.height;
  const c = document.createElement('canvas'); c.width = w; c.height = hgt;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, w, hgt);
  const cache = new Map(), sx = w / 8, sy = hgt / 4;
  for (let y = 0; y < hgt; y++) {
    const row = Math.floor(y / sy);
    for (let x = 0; x < w; x++) {
      const cell = row >= 3 ? 24 : row * 8 + Math.floor(x / sx), o = RECOLOR[CLS[cell]];
      if (!o) continue;
      const i = (y * w + x) * 4, r = d.data[i], gg = d.data[i + 1], b = d.data[i + 2];
      const key = cell * 16777216 + (r << 16 | gg << 8 | b);
      let res = cache.get(key);
      if (!res) {
        const [h0, s0, l0] = rgb2hsl(r, gg, b);
        res = hsl2rgb(o.h ?? h0, o.s ?? s0, clamp(l0 * (o.lm ?? 1) + (o.la ?? 0), 0.02, 0.97));
        cache.set(key, res);
      }
      d.data[i] = res[0]; d.data[i + 1] = res[1]; d.data[i + 2] = res[2];
    }
  }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.flipY = tex.flipY; t.colorSpace = tex.colorSpace; t.magFilter = tex.magFilter; t.minFilter = tex.minFilter;
  return t;
}

const RECOLORS = { crimsonEdge: recolorAtlas };
// Recolor every texture map under root once (a model that shares one atlas recolors it once, as before step 4).
function recolorMaps(root, kind) {
  const fn = RECOLORS[kind]; if (!fn) { console.warn('hero: unknown recolor', kind); return; }
  const done = new Map();
  root.traverse(o => {
    if (!o.isMesh || !o.material.map) return;
    const src = o.material.map; if (!done.has(src)) done.set(src, fn(src));
    o.material = o.material.clone(); o.material.map = done.get(src);
  });
}
// Build one hero model from its HERO_MODELS entry: load, recolor, toon materials, visibility, scale. The weapon and the gear come from hero/equipment.js.
async function buildModel(cfg) {
  const { scene: body, animations } = await loadModel(cfg.url);
  if (cfg.recolor) recolorMaps(body, cfg.recolor);
  toonify(body, { outline: cfg.outline, outlineColor: OUTLINE, inputs: cfg.materials, outlineMask: cfg.outlineMask });
  for (const n of cfg.hide || []) setVisible(body, n, false);
  for (const n of cfg.show || []) setVisible(body, n, true);
  if (cfg.scale && cfg.scale !== 1) body.scale.multiplyScalar(cfg.scale);
  return { body, animations };
}

// Rune strip + rune marks + halo/tip sprites on the sword mesh (port of concepts/hero.js addBladeGlow).
function addBladeGlow(sword) {
  const g = sword.geometry; g.computeBoundingBox();
  const V3 = THREE.Vector3;
  const bb = g.boundingBox, size = bb.getSize(new V3()), s = [size.x, size.y, size.z], mn = [bb.min.x, bb.min.y, bb.min.z];
  const ax = s.indexOf(Math.max(...s)), oth = [0, 1, 2].filter(i => i !== ax);
  const wAx = s[oth[0]] >= s[oth[1]] ? oth[0] : oth[1], tAx = oth[0] === wAx ? oth[1] : oth[0];
  const N = 24, ext = new Array(N).fill(0), extT = new Array(N).fill(0);
  const wc = mn[wAx] + s[wAx] / 2, tc = mn[tAx] + s[tAx] / 2, pos = g.attributes.position, v = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    v[0] = pos.getX(i); v[1] = pos.getY(i); v[2] = pos.getZ(i);
    const b = Math.min(N - 1, Math.floor((v[ax] - mn[ax]) / s[ax] * N));
    ext[b] = Math.max(ext[b], Math.abs(v[wAx] - wc)); extT[b] = Math.max(extT[b], Math.abs(v[tAx] - tc));
  }
  let guard = 0; ext.forEach((e, i) => { if (e > ext[guard]) guard = i; });
  const dir = (N - 1 - guard) >= guard ? 1 : -1;
  const bladeBuckets = dir > 0 ? N - 1 - guard : guard;
  const mid = guard + dir * Math.round(bladeBuckets * 0.5);
  const bw = Math.max(ext[mid], 0.001) * 2, bt = Math.max(extT[mid], 0.001) * 2;
  const startAxis = mn[ax] + s[ax] * ((guard + (dir > 0 ? 1.6 : -0.6)) / N), endAxis = dir > 0 ? mn[ax] + s[ax] : mn[ax];
  const len = Math.abs(endAxis - startAxis);
  const base = new THREE.Color(RUNE), base2 = new THREE.Color(RUNE2);
  const mats = [], made = []; // made: every object the glow adds (removed and disposed with it)
  const box = (along, length, wid, thick, color) => {
    const m = new THREE.MeshBasicMaterial({ color: color.clone() }); m.userData.base = color; mats.push(m);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m); made.push(mesh);
    const sc = [1, 1, 1], p = [0, 0, 0]; sc[ax] = length; sc[wAx] = wid; sc[tAx] = thick;
    p[ax] = startAxis + dir * along; p[wAx] = wc; p[tAx] = tc;
    mesh.scale.set(...sc); mesh.position.set(...p); mesh.castShadow = false; sword.add(mesh); return mesh;
  };
  box(len * 0.5, len * 0.78, bw * 0.26, bt * 1.45, base);
  for (const f of [0.14, 0.34, 0.54, 0.74, 0.92]) box(len * f, len * 0.045, bw * 0.62, bt * 1.6, base2);
  const halo = glowSprite(RUNE, len * 0.3); const hp = [0, 0, 0]; hp[ax] = startAxis + dir * len * 0.6; hp[wAx] = wc; hp[tAx] = tc;
  halo.position.set(...hp); sword.add(halo); made.push(halo);
  const bp = new THREE.Object3D(), bpp = [0, 0, 0]; bpp[ax] = startAxis + dir * len * 0.1; bpp[wAx] = wc; bpp[tAx] = tc; bp.position.set(...bpp); sword.add(bp); made.push(bp); // weapon trail base point
  const tip = glowSprite(RUNE2, len * 0.16); const tp = [0, 0, 0]; tp[ax] = endAxis; tp[wAx] = wc; tp[tAx] = tc; tip.position.set(...tp); sword.add(tip); made.push(tip);
  const fn = (level, t) => {
    const pulse = 0.85 + 0.15 * Math.sin(t * 4);
    for (const m of mats) m.color.copy(m.userData.base).multiplyScalar((1.2 + 2.4 * level) * pulse);
    halo.material.opacity = 0.1 + 0.15 * level; tip.material.opacity = 0.25 + 0.25 * level;
  };
  fn.tip = tip; fn.base = bp;
  fn.dispose = () => { for (const o of made) { o.removeFromParent(); if (o.isMesh) o.geometry.dispose(); o.material?.dispose(); } };
  return fn;
}

const LOCO = { idle: 1, walk: 1, run: 1 };
const ATTACK_ROLES = { attack: 1, attack2: 1, attack3: 1 };
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export async function init(game) {
  const { scene } = game;
  const world = () => game.world;
  const camp = game.world?.camp || { x: 0, z: 0 };
  const groundAt = (x, z) => game.world?.heightAt?.(x, z) ?? 0;

  // ---- model (HERO_MODELS in config.js; ?hero=<id> picks another one; a failed model falls back to HERO_MODEL_FALLBACK) ----
  const want = new URLSearchParams(location.search).get('hero');
  let modelId = want && HERO_MODELS[want] ? want : HERO_MODEL_DEFAULT, built;
  if (want && !HERO_MODELS[want]) console.warn(`hero: unknown model "${want}", using ${HERO_MODEL_DEFAULT}`);
  try { built = await buildModel(HERO_MODELS[modelId]); }
  catch (e) {
    if (modelId === HERO_MODEL_FALLBACK) throw e;
    console.warn(`hero: model "${modelId}" failed (${e.message}), using ${HERO_MODEL_FALLBACK}`);
    modelId = HERO_MODEL_FALLBACK; built = await buildModel(HERO_MODELS[modelId]);
  }
  const cfg = HERO_MODELS[modelId], { body, animations } = built;

  const obj = new THREE.Group(); obj.name = 'hero'; obj.add(body);
  const pos = obj.position;
  const saved = game.progress?.pos;
  const start = saved && !game.world?.blocked?.(saved.x, saved.z, 0.6) ? saved : camp;
  pos.set(start.x, groundAt(start.x, start.z), start.z);
  scene.add(obj);

  // ---- blob shadow ----
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20),
    new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 1; scene.add(shadow);

  // ---- dust puffs ----
  const puffs = [];
  for (let i = 0; i < 8; i++) {
    const s = glowSprite(0xc9b99a, 0.4); s.material.opacity = 0; s.material.blending = THREE.NormalBlending; s.visible = false; scene.add(s);
    puffs.push({ s, life: 0 });
  }
  let dustT = 0, puffI = 0;

  // ---- equipment (hero/equipment.js): the weapon and the gear visuals; ?gear=slot:id,... is a dev override ----
  const wq = new URLSearchParams(location.search), gearItems = () => game.progress?.equipped?.() || {}, devgear = wq.has('devgear'); // ?devgear: dev-only visuals (PoC files, local tests)
  const resolve = () => resolveGear({ catalogue: EQUIPMENT_MODELS, heroId: modelId, devgear, loadout: cfg.loadout, fromItems: !!cfg.gearFromItems, items: gearItems(), itemVisuals: ITEM_VISUALS, gear: wq.get('gear') });
  let wrig = null, tipFn, baseFn, bindClips = null; // bindClips: set with the mixer (below); wrig = { glow, tip, base, offhand } of the current weapon; tipFn / baseFn = hero.bladeTip / bladeBase
  const eq = createEquipment({ body, modelId, cfg, catalogue: EQUIPMENT_MODELS, recolor: recolorMaps, outlineColor: OUTLINE, makeGlow: addBladeGlow, devgear,
    onChange(slot) { // the weapon changed: the trail, the glow and the offhand point follow it
      if (slot !== 'weapon') return;
      wrig = eq.weapon();
      tipFn = wrig?.tip ? (out = new THREE.Vector3()) => wrig.tip.getWorldPosition(out) : undefined; // no weapon: no trail
      baseFn = wrig?.base ? (out = new THREE.Vector3()) => wrig.base.getWorldPosition(out) : undefined;
      bindClips?.(); // a weapon with its own move set (Trailmark) changes the clip map
    } });
  const gear0 = resolve(); for (const w of gear0.warnings) console.warn('hero: ' + w);
  eq.setHidden('helmet', game.settings?.helmetVisible === false); // the helmet option (settings.js helmetVisible)
  await eq.set(gear0.slots);
  const dflt = resolveGear({ catalogue: EQUIPMENT_MODELS, heroId: modelId, devgear, loadout: cfg.loadout }).slots; // a visual that failed to load (a dev-only PoC file on the published game): the loadout's one
  for (const [s, id] of Object.entries(gear0.slots)) if (id && !eq.gear()[s] && dflt[s] && dflt[s] !== id) await eq.equip(s, dflt[s]);

  // ---- animation ----
  const mixer = new THREE.AnimationMixer(body);
  const actions = {};
  let current = null, curName = '', baseName = 'idle', onDone = null, atkScale = 1, atkScales = {}, holdT = 0, lastAps = 1; // atkScales: per-role swing scale (cfg.attackPerRole models only)
  // role -> action: the weapon's own clips (EQUIPMENT_MODELS clips) where the file has them, else the model's clips. On a weapon swap a looping role
  // crossfades to its new clip; a one-shot clip runs to its end.
  bindClips = () => {
    const wc = eq.entry('weapon')?.clips || {};
    for (const k of new Set([...Object.keys(cfg.clips), ...Object.keys(wc)])) {
      const clip = [wc[k], cfg.clips[k]].filter(Boolean).map(n => THREE.AnimationClip.findByName(animations, n)).find(Boolean);
      if (clip) actions[k] = mixer.clipAction(clip); else { delete actions[k]; if (cfg.clips[k]) console.warn('hero: no clip', cfg.clips[k]); }
    }
    if (baseName === 'walk' && !actions.walk) baseName = 'run';
    if (LOCO[curName] && actions[curName] !== current) play(actions[curName] ? curName : baseName);
  };
  bindClips();
  const clipDur = n => actions[n]?.getClip().duration || 1;

  function play(name, { once, timeScale, onDone: cb } = {}) {
    holdT = 0; // any new clip ends an attack hold (cfg.comboHold)
    if (name === 'death' && hero.alive) { die(); return; }
    const a = actions[name]; if (!a) return;
    const loop = LOCO[name] ? !once : false;
    if (LOCO[name] && !once) { // base state
      baseName = name;
      if (curName === name && a.isRunning()) { if (timeScale) a.timeScale = timeScale; return; }
    }
    a.reset();
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.clampWhenFinished = !loop;
    a.timeScale = timeScale ?? (cfg.attackPerRole ? atkScales[name] : undefined) ?? clipScale(name, atkScale, cfg.clipSpeed);
    if (current && current !== a) a.crossFadeFrom(current, name === 'death' ? 0.1 : 0.12, false);
    a.play();
    current = a; curName = name; onDone = cb || null;
    if (cfg.comboHold && ATTACK_ROLES[name]) holdT = 1 / lastAps + HERO.comboResetS; // the combo window: same time as combat's combo reset
  }
  mixer.addEventListener('finished', e => {
    if (e.action !== current || curName === 'death') return;
    const cb = onDone; onDone = null;
    cb?.();
    if (cfg.comboHold && ATTACK_ROLES[curName]) return; // comboHold: keep the last pose of the attack; the frame loop releases it
    if (e.action === current) play(baseName); // callback may already have started another clip
  });

  // ---- hero object ----
  const hero = {
    obj, pos, facing: 0, hp: game.stats?.maxHp ?? HERO.baseHp, radius: 0.6, alive: true, invulnerable: false,
    play, hasClip: r => !!actions[r], // does the model have a clip for this role (combat: attack3, buff2)
    attackTimeScale(aps) {
      lastAps = aps;
      const d = Math.max(clipDur('attack'), 0.01);
      atkScale = Math.max(0.8, d * aps);
      if ((curName === 'attack' || curName === 'attack2') && current) current.timeScale = atkScale;
      if (cfg.attackPerRole) { // one scale per attack role: its clip length x aps (a swing lasts 1 / aps)
        for (const r of ['attack', 'attack2', 'attack3']) if (actions[r]) atkScales[r] = Math.max(0.8, clipDur(r) * aps);
        if (atkScales[curName] && current) current.timeScale = atkScales[curName];
      }
      return atkScale;
    },
    get bladeTip() { return tipFn; }, get bladeBase() { return baseFn; }, // follow the current weapon (undefined: no weapon, no trail)
    model: modelId, mixer, // model id in use; mixer for test drivers (fixed poses)
    equip: (slot, id) => eq.equip(slot, id), gear: () => eq.gear(),
    setHelmetVisible(v) { if (game.setSetting) game.setSetting('helmetVisible', !!v); eq.setHidden('helmet', !v); }, // saved in the settings; kept on swaps // current visuals: slot -> EQUIPMENT_MODELS id (null: empty)
    anchor(role) { const n = cfg.anchors?.[role]; return n ? findNode(body, n) : null; }, // bone for an attachment role (handR, head, ...)
    hitStop(t) { stopT = Math.max(stopT, t); }, // freeze the animation for t seconds (crit or Rupture hit); movement goes on
    setRuneGlow(level) { glowLevel = clamp(level, 0, 1); },
    respawn() {
      hero.alive = true; hero.invulnerable = false;
      hero.hp = game.stats?.maxHp ?? HERO.baseHp;
      const c = game.world?.camp || camp;
      pos.set(c.x, groundAt(c.x, c.z), c.z);
      baseName = 'idle'; current?.stop(); current = null; curName = '';
      play('idle');
    },
  };
  let glowLevel = 0.25, stopT = 0;
  game.hero = hero;
  const hp = createHandPoses({ body, animations, HP: HAND_POSES }), ik = cfg.offhandIk ? createOffhandIk({ root: obj, body, chain: cfg.offhandIk, HP: HAND_POSES }) : null;
  hero.rig = { eq, hp, ik, off: { hands: false, ik: false } }; // for test drivers: equipment, hand poses, left-arm IK (null when the model has none); off: layer switches
  // after the mixer: finger poses (hand states of the weapon + the action), then the left-arm IK (the offhand point of the weapon)
  function layers(dt) {
    if (!hp && !ik) return;
    const act = hero.alive ? curName : 'death', ents = eq.entries();
    if (!hero.rig.off.hands) hp?.update(dt, handStates(ents, act, HAND_POSES, ik ? ik.info.weight > 0.5 : true)); // held: the IK holds the weapon (last frame's weight)
    const win = ikWindowsFor(eq.entry('weapon'), modelId); // Trailmark: the IK holds the handle only inside the clip-time window of the role
    ik?.update(dt, !hero.rig.off.ik && ikWanted(act, wrig, eq.entry('offhand'), HAND_POSES, win, current?.time ?? 0, current?.getClip().duration ?? 0), wrig?.offhand);
  }
  // test driver: show clip `name` at `t` s with every layer applied (one synchronous call, so no frame runs in between)
  hero.pose = (name, t = 0) => { mixer.stopAllAction(); current = null; curName = ''; play(name, { timeScale: 0 }); actions[name].time = t; mixer.update(0); layers(1); mixer.update(0); layers(1); }; // twice: the hand state reads the IK weight of the call before
  // gear from the equipped items (models with gearFromItems): follow the bag events
  game.on('settings', s => eq.setHidden('helmet', s.helmetVisible === false));
  const warned = new Set(); // each skipped visual is reported once
  if (cfg.gearFromItems) game.on('bag', () => { const r = resolve(); for (const w of r.warnings) if (!warned.has(w)) { warned.add(w); console.warn('hero: ' + w); } for (const [s, id] of Object.entries(r.slots)) if ((eq.gear()[s] ?? null) !== id) eq.equip(s, id); });

  function die() {
    if (!hero.alive) return;
    hero.alive = false; hero.hp = Math.min(hero.hp, 0);
    play('death');
  }
  game.on('heroDeath', () => die());
  // travel to a waystone: short rune flash, hero lands 2 m south of the stone
  let travel = null, travelT = 0;
  const flash = glowSprite(RUNE, 3); flash.material.opacity = 0; flash.visible = false; scene.add(flash);
  game.on('travel', ({ id } = {}) => {
    const ws = game.world?.waystones?.find(w => w.id === id); if (!ws) return;
    travel = { x: ws.x, z: ws.z + 3.5 }; travelT = 0.4;
    if (game.input) { game.input.attackLocked = false; game.input.attackHeld = false; }
  });
  game.on('progress', () => { const m = game.stats?.maxHp; if (m != null && hero.hp > m) hero.hp = m; });

  play('idle');
  mixer.update(0);
  obj.rotation.y = hero.facing + Math.PI;

  // ---- test driver (?herotest) ----
  const q = new URLSearchParams(location.search), test = q.has('herotest'), drive = test && q.get('herotest') !== 'idle';
  if (test) window.__game = game;
  let testT = 0, testAtk = 0;
  if (test) {
    let lit = false; scene.traverse(o => { if (o.isLight) lit = true; });
    if (!lit) {
      scene.background = new THREE.Color(0x2a3a4a);
      scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x445544, 1.6));
      const sun = new THREE.DirectionalLight(0xfff0dd, 2.2); sun.position.set(6, 12, 4); scene.add(sun);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshToonMaterial({ color: 0x4a6a46 }));
      floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    }
  }

  // ---- per frame ----
  const dirV = new THREE.Vector3();
  let speedNow = 0;
  function update(dt, t) {
    if (drive) {
      testT += dt; testAtk += dt;
      game.input.move.x = Math.cos(testT * 0.8); game.input.move.z = Math.sin(testT * 0.8);
      if (testAtk > 2) { testAtk = 0; play('attack'); }
    }
    if (hero.alive && hero.hp <= 0) die();
    if (travelT > 0) {
      const before = travelT; travelT = Math.max(0, travelT - dt);
      if (travel && before > 0.2 && travelT <= 0.2) {
        pos.set(travel.x, groundAt(travel.x, travel.z), travel.z); travel = null;
        game.progress?.savePos?.(pos.x, pos.z);
      }
      flash.visible = true; flash.position.set(pos.x, pos.y + 1.2, pos.z);
      const k = Math.abs(travelT - 0.2) / 0.2; // 1 at the ends, 0 at the swap
      flash.material.opacity = 1 - k; flash.scale.setScalar(2 + 3 * (1 - k));
      body.visible = k > 0.35;
      if (travelT === 0) { flash.visible = false; body.visible = true; }
    }

    // movement
    const mv = game.input?.move || { x: 0, z: 0 };
    let mx = mv.x, mz = mv.z; const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const locked = (game.combat?.lockMove ?? 0) > 0;
    let moving = false;
    if (hero.alive && !locked && len > 0.08) {
      const k = HERO.moveSpeed * (1 + (game.stats?.moveSpeed || 0) / 100) * ((game.combat?.buffs?.tailwind ?? 0) > 0 ? UPGRADE_VALUES.tailwindSpeed : 1); // gear move speed
      const nx = pos.x + mx * k * dt, nz = pos.z + mz * k * dt, speed = Math.hypot(mx, mz) * k;
      const w = world(), r = hero.radius;
      if (!w?.blocked || !w.blocked(nx, nz, r)) { pos.x = nx; pos.z = nz; moving = true; }
      else if (!w.blocked(nx, pos.z, r)) { pos.x = nx; moving = true; }
      else if (!w.blocked(pos.x, nz, r)) { pos.z = nz; moving = true; }
      const want = Math.atan2(-mx, -mz);
      if (!(game.combat?.faceLockT > 0)) hero.facing += angDiff(hero.facing, want) * (1 - Math.exp(-dt * 16)); // locked from swing start to the hit frame
      speedNow = speed;
    }
    pos.y = groundAt(pos.x, pos.z);
    obj.rotation.y = hero.facing + Math.PI;

    // locomotion state (a one-shot clip keeps running until it ends)
    // walk: only with a walk clip and cfg.walk [below, above] (look only; speed and rules unchanged), with a gap so the clips do not flicker
    const walk = !!(moving && actions.walk && cfg.walk && speedNow < HERO.moveSpeed * cfg.walk[baseName === 'walk' ? 1 : 0]);
    const wantBase = moving ? (walk ? 'walk' : 'run') : 'idle', locoTs = n => n === 'walk' ? clamp(speedNow / (HERO.moveSpeed * cfg.walk[0]), 0.5, 1.6) : speedNow / HERO.moveSpeed * (cfg.locoSpeed?.[n] ?? 1); // locoSpeed: per-model run speed-up
    if (wantBase !== baseName) {
      baseName = wantBase;
      if (LOCO[curName]) play(wantBase, { timeScale: wantBase !== 'idle' ? locoTs(wantBase) : 1 });
    } else if (moving && (curName === 'run' || curName === 'walk') && current) current.timeScale = clamp(locoTs(curName), 0.5, 1.6);

    if (holdT > 0) { // comboHold: a finished attack holds its pose; back to the base clip when the combo window ends or the hero moves
      const hs = holdStep(holdT, !!current?.paused, moving, dt); holdT = hs.holdT;
      if (hs.release && ATTACK_ROLES[curName]) play(baseName, { timeScale: baseName !== 'idle' ? locoTs(baseName) : 1 });
    }
    if (stopT > 0) stopT -= dt;
    mixer.update(stopT > 0 ? dt * COMBAT_RULES.hitStopHero : dt);
    layers(dt);
    wrig?.glow?.(glowLevel, t);

    // blob shadow
    shadow.position.set(pos.x, pos.y + 0.03, pos.z);

    // dust
    if (moving && curName === 'run') {
      dustT += dt;
      if (dustT > 0.16) {
        dustT = 0; const p = puffs[puffI++ % puffs.length];
        dirV.set(Math.random() - 0.5, 0, Math.random() - 0.5).multiplyScalar(0.3);
        p.s.position.set(pos.x - mx * 0.3 + dirV.x, pos.y + 0.12, pos.z - mz * 0.3 + dirV.z);
        p.life = 0.45; p.s.visible = true;
      }
    }
    for (const p of puffs) {
      if (p.life <= 0) { if (p.s.visible) { p.s.visible = false; } continue; }
      p.life -= dt; const k = 1 - clamp(p.life / 0.45, 0, 1);
      p.s.material.opacity = 0.4 * (1 - k); p.s.scale.setScalar(0.25 + 0.5 * k); p.s.position.y += dt * 0.25;
    }
  }
  module_update = update;
}
let module_update = null;
export function update(dt, t) { module_update?.(dt, t); }
