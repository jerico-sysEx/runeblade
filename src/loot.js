// Loot: drops on 'kill' (items.rollDrops with the monster's loot table), ground items (gems + beams), auto pickup, full bag.
// Contract: src/CONTRACT.md (loot.js). Ground items are saved (progress.ground), so a full bag never loses an item.
// Ground limits (items.groundPlace): Common-Epic items above groundMax are salvaged (lowest first, with a toast); protected items
// (items.isProtected) never are. Above groundShown drawn items, a protected item waits in the save (x null) and appears next to the hero when room frees up.
// Optional auto-salvage (settings.autoSalvage, off by default): Common and Uncommon items turn into Rune Shards on pickup.
// Draw cost: 2 InstancedMeshes (gems for all items, beams for Rare and better), hidden when empty.
import * as THREE from 'three';
import { ITEM_RULES as IR, TRIAL, MYTHIC } from './config.js';
import { rollDrops, salvageValue, itemColor, isProtected, groundPlace, RARITY_KEYS, mythicDrop } from './items.js';

const MAX = IR.groundShown, POP = 0.5; // seconds of the drop arc; no pickup before it lands
const FORCE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('lootdrop') ? 1 : 0; // test drivers: every kill drops
const BEAM_H = [0, 0, 2.6, 3.6, 4.6, 6.0]; // by rarity rank (Common, Uncommon: no beam; Mythic 6.0, the tallest); uniques 5.2
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color(), _y = new THREE.Vector3(0, 1, 0);
const AUTO = ['common', 'uncommon']; // auto-salvage rarities
const rank = it => RARITY_KEYS.indexOf(it.rarity) + (it.unique ? 0.5 : 0);

let G, gems, beams, list = [], waiting = [], savedRef = null, fullT = 0, dirtyColors = true;

function beamTexture() { // vertical fade: bright at the ground, gone at the top
  const c = document.createElement('canvas'); c.width = 4; c.height = 64;
  const x = c.getContext('2d'), g = x.createLinearGradient(0, 64, 0, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.35, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 4, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const prog = () => G.progress;
const ground = (x, z) => G.world?.heightAt?.(x, z) ?? 0;
function save() { prog().setGround([...list, ...waiting.map(item => ({ item, x: null, z: null }))]); savedRef = prog().ground(); }
const near = (i = 0) => { const h = G.hero?.pos, c = G.world?.camp || { x: 0, z: 0 }, a = i * 2.4; return [(h?.x ?? c.x) + Math.cos(a) * 1.2, (h?.z ?? c.z) + Math.sin(a) * 1.2]; };
function load() {
  const all = prog().ground();
  list = []; waiting = [];
  all.forEach((g, i) => {
    if (list.length >= MAX) { waiting.push(g.item); return; }
    let x = g.x, z = g.z;
    if (x == null) [x, z] = near(i); // from an overfull bag, or an item that waited
    list.push({ item: g.item, x, z, t: POP, fx: x, fz: z });
  });
  savedRef = all; dirtyColors = true;
  if (all.some((g, i) => g.x == null && i < MAX)) save(); // keep the positions given at load
}

function salvageOut(item) { const n = salvageValue(item); prog().addShards(n); G.emit('lootSalvaged', { item, shards: n }); }
// Put an item on the ground at x, z (from fx, fz with a short arc). Ground limits: items.groundPlace.
function add(item, x, z, fx = x, fz = z) {
  const r = groundPlace(list.map(g => g.item), item);
  if (r.remove >= 0) { salvageOut(list.splice(r.remove, 1)[0].item); dirtyColors = true; }
  if (r.salvageNew) { salvageOut(item); return; }
  if (r.wait) { waiting.push(item); G.emit('lootWaiting', { item }); return; } // never salvaged: appears when room frees up
  list.push({ item, x, z, t: 0, fx, fz }); dirtyColors = true;
}
// A shown item left the ground: the oldest waiting item drops next to the hero.
function refill() {
  while (waiting.length && list.length < MAX) { const [x, z] = near(list.length), h = G.hero?.pos; list.push({ item: waiting.shift(), x, z, t: 0, fx: h?.x ?? x, fz: h?.z ?? z }); dirtyColors = true; }
}

function onKill(e) {
  const m = e?.monster; if (!m?.type || !m.pos || !prog()) return;
  const p = prog();
  // the trial boss (monster.trial): its type's table (Grave Knight) at TRIAL.lootLevel
  let { items, unique } = rollDrops(Math.random, m.type, m.trial ? TRIAL.lootLevel : m.level, { given: p.uniquesGiven(), makeId: () => p.newId(), minChance: FORCE });
  if (unique) p.markUnique(unique);
  // Mythic (Batch C2): the Grave Knight after Rune Sovereign (not the trial boss), with bad-luck protection and missing slots first
  if (m.type === MYTHIC.boss && !m.trial && (p.stage?.() ?? 0) >= MYTHIC.stage && p.setMythicPity) {
    const onGround = [...list.map(g => g.item), ...waiting].filter(it => it.rarity === 'mythic' && !it.unique).map(it => it.slot);
    const r = mythicDrop(Math.random, items, { pity: p.mythicPity, owned: [...new Set([...p.mythicSlots(), ...onGround])], level: m.level });
    items = r.items; p.setMythicPity(r.pity);
    if (r.mythic) { p.flush?.(); G.emit('mythicDrop', { item: r.mythic }); }
  }
  items.forEach((it, i) => {
    let x = m.pos.x, z = m.pos.z;
    for (let k = 0; k < 6; k++) { // a free spot 0.9-1.5 m away
      const a = Math.random() * Math.PI * 2 + i * 2.1, r = 0.9 + Math.random() * 0.6, nx = m.pos.x + Math.cos(a) * r, nz = m.pos.z + Math.sin(a) * r;
      if (!G.world?.blocked?.(nx, nz, 0.3)) { x = nx; z = nz; break; }
    }
    add(it, x, z, m.pos.x, m.pos.z);
    G.emit('lootDrop', { item: it });
  });
  if (items.length) save();
}

export async function init(game) {
  G = game;
  gems = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.2), new THREE.MeshBasicMaterial({ toneMapped: false }), MAX);
  beams = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 1, 10, 1, true).translate(0, 0.5, 0),
    new THREE.MeshBasicMaterial({ map: beamTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false }), MAX); // additive: draw order does not matter, so 1 pass (not 2)
  for (const m of [gems, beams]) {
    m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = m.receiveShadow = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, _c.set(0xffffff)); game.scene.add(m);
  }
  game.loot = { items: () => list, waiting: () => waiting, add: (item, x, z) => { add(item, x, z); save(); } }; // for the HUD and test drivers
  load();
  game.on('kill', onKill);
  game.on('bag', () => { if (prog().ground() !== savedRef) load(); }); // a wipe or an import replaced the save
}

export function update(dt) {
  const h = G.hero, p = prog(); if (!p) return;
  if (fullT > 0) fullT -= dt;
  // pickup
  if (h?.alive && h.pos) {
    for (let i = list.length - 1; i >= 0; i--) {
      const g = list[i]; if (g.t < POP || Math.hypot(g.x - h.pos.x, g.z - h.pos.z) > IR.pickupRadius) continue;
      if (G.settings?.autoSalvage && AUTO.includes(g.item.rarity) && !isProtected(g.item)) {
        const n = salvageValue(g.item); p.addShards(n); list.splice(i, 1); dirtyColors = true; refill(); save(); G.emit('lootSalvaged', { item: g.item, shards: n, auto: true });
      } else if (p.addItem(g.item)) { list.splice(i, 1); dirtyColors = true; refill(); save(); G.emit('lootPickup', { item: g.item }); }
      else if (fullT <= 0) { fullT = 4; G.emit('bagFull', { item: g.item }); }
    }
  }
  // visuals
  let nb = 0;
  const tt = G.time || 0;
  list.forEach((g, i) => {
    if (g.t < POP) g.t += dt;
    const k = Math.min(1, g.t / POP), x = g.fx + (g.x - g.fx) * k, z = g.fz + (g.z - g.fz) * k, y0 = ground(x, z);
    const big = g.item.unique ? 1.35 : 1 + rank(g.item) * 0.06;
    _p.set(x, y0 + 0.45 + Math.sin(Math.PI * k) * 1.1 + Math.sin(tt * 2.4 + i) * 0.07, z);
    _q.setFromAxisAngle(_y, tt * 1.8 + i); _s.setScalar(big);
    gems.setMatrixAt(i, _m.compose(_p, _q, _s));
    if (dirtyColors) gems.setColorAt(i, _c.set(itemColor(g.item)));
    const r = Math.floor(rank(g.item)), bh = g.item.unique ? 5.2 : BEAM_H[r] || 0;
    if (bh && k >= 1) {
      _p.set(x, y0, z); _q.identity(); _s.set(1 + 0.08 * Math.sin(tt * 3 + i), bh, 1 + 0.08 * Math.sin(tt * 3 + i));
      beams.setMatrixAt(nb, _m.compose(_p, _q, _s));
      beams.setColorAt(nb, _c.set(itemColor(g.item)));
      nb++;
    }
  });
  gems.count = list.length; gems.visible = list.length > 0; gems.instanceMatrix.needsUpdate = true;
  if (dirtyColors && gems.instanceColor) gems.instanceColor.needsUpdate = true;
  beams.count = nb; beams.visible = nb > 0; beams.instanceMatrix.needsUpdate = true;
  if (beams.instanceColor) beams.instanceColor.needsUpdate = true;
  dirtyColors = false;
}
