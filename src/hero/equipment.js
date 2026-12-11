// Hero equipment layer (readiness step 6): load, fit, toonify, attach, swap and dispose the visuals of EQUIPMENT_MODELS (config.js) on a hero body.
// Look only. Dispose rule: loadModel() caches the glTF and SkeletonUtils.clone() shares geometries and source textures between clones, so a swap
// disposes only what it created: toon materials, recolor CanvasTextures, rebuilt skeletons and the blade glow. Outline materials are cached in toon.js.
import * as THREE from 'three';
import { loadModel } from '../fx/load.js';
import { toonify } from '../fx/toon.js';
import { findNode, firstMesh } from './nodes.js';
import { unusable } from './rules.js';

const clean = THREE.PropertyBinding.sanitizeNodeName, D2R = Math.PI / 180;

// body: the hero model root. recolor(root, kind): recolors the maps under root (hero.js). makeGlow(mesh): blade glow of a weapon mesh, with .tip .base .dispose.
export function createEquipment({ body, modelId, cfg, catalogue, recolor, outlineColor, makeGlow, devgear = false, onChange = () => {} }) {
  // rest rotation of each bone, relative to the body, taken now (the bind pose; the mixer has not run)
  const rest = new Map(), qb = new THREE.Quaternion().invert(), tq = new THREE.Quaternion();
  body.updateMatrixWorld(true); body.getWorldQuaternion(qb).invert();
  body.traverse(o => { if (o.isBone) rest.set(o.name, o.getWorldQuaternion(tq).premultiply(qb).clone()); });
  // nodes of the hero model itself (the Knight's baked sword, helmet, cape): never a node this layer attached (those carry userData.equipped, and may share the name)
  const baked = name => { const k = clean(name); let hit = null; body.traverse(o => { if (!hit && !o.userData.equipped && (o.name === name || o.name === k)) hit = o; }); return hit; };
  const setVisible = (name, v) => { const o = baked(name); if (o) { o.visible = v; if (o.userData.outline) o.userData.outline.visible = v; } };
  const boneOf = part => findNode(body, cfg.anchors?.[part.anchor] ?? part.anchor);

  const warned = new Set(), cur = {}, tokens = {}, fbCache = new Map(); // cur: slot -> live instance
  const fitOf = (entry, part) => { const { parts, ...g } = entry.fit?.[modelId] || {}; return { position: part.position, rotation: part.rotation, scale: part.scale, ...g, ...parts?.[part.node] }; };
  function applyFit(node, f, frame, bone) {
    if (f.scale != null) Array.isArray(f.scale) ? node.scale.set(...f.scale) : node.scale.setScalar(f.scale);
    if (f.position) node.position.set(...f.position);
    if (f.rotation) node.rotation.set(f.rotation[0] * D2R, f.rotation[1] * D2R, f.rotation[2] * D2R);
    if (frame === 'world') { // authored world-aligned at the joint: undo the bone's rest rotation so the part stays world-aligned in the bind pose
      const inv = (rest.get(bone.name) || new THREE.Quaternion()).clone().invert();
      node.position.applyQuaternion(inv); node.quaternion.premultiply(inv);
    }
  }
  // skinned part: bind its skin to the hero bones with the same names (a mesh and its outline share one rebuilt skeleton)
  function rebind(node, inst) {
    const byName = new Map(); body.traverse(b => { if (b.isBone) byName.set(clean(b.name), b); });
    const made = new Map(); let n = 0;
    node.traverse(m => {
      if (!m.isSkinnedMesh) return; n++;
      const old = m.skeleton; if (!made.has(old)) {
        const sk = new THREE.Skeleton(old.bones.map(b => byName.get(clean(b.name)) || b), old.boneInverses.map(x => x.clone()));
        made.set(old, sk); inst.own.skels.push(sk);
      }
      m.bind(made.get(old), m.bindMatrix);
    });
    if (!n) throw new Error('skinned part has no SkinnedMesh');
  }

  async function build(slot, id) {
    const entry = catalogue[id], key = slot + ':' + id;
    if (fbCache.has(key)) return fbCache.get(key);
    const inst = { slot, id, entry, parts: [], own: { mats: [], texs: [], skels: [] }, rig: null, fromBody: false };
    const scenes = new Map();
    for (const part of entry.parts) {
      const hit = part.fromBody && baked(part.node);
      if (hit) { inst.fromBody = true; inst.parts.push({ node: hit, parent: null }); continue; }
      if (!part.url) throw new Error(`part "${part.node}" is not in the hero model and has no url`);
      if (!scenes.has(part.url)) scenes.set(part.url, (await loadModel(part.url)).scene);
      const scene = scenes.get(part.url), node = part.node ? findNode(scene, part.node) : scene;
      if (!node) throw new Error(`node "${part.node}" not found in ${part.url}`);
      if (part.recolor) { recolor(node, part.recolor); node.traverse(o => { if (o.isMesh && o.material.map?.isCanvasTexture) inst.own.texs.push(o.material.map); }); }
      const skinned = part.attach === 'skinned', bone = skinned ? body : boneOf(part);
      if (!bone) throw new Error(`anchor "${part.anchor}" not found`);
      node.removeFromParent(); node.userData.equipped = true;
      if (skinned) rebind(node, inst);
      toonify(node, { outline: cfg.outline, outlineColor, inputs: part.materials || 'legacy' });
      node.traverse(o => { if (o.isMesh && !o.userData.isOutline) { inst.own.mats.push(o.material); if (part.emissive != null) o.material.emissiveIntensity = part.emissive; } });
      if (!skinned) applyFit(node, fitOf(entry, part), part.frame, bone);
      inst.parts.push({ node, parent: bone });
    }
    if (entry.slot === 'weapon') {
      const root = inst.parts[0].node, rig = inst.rig = { glow: null, tip: findNode(root, 'tip'), base: findNode(root, 'blade_base'), offhand: null };
      const mesh = entry.glow === false ? null : firstMesh(root);
      if (mesh) { rig.glow = makeGlow(mesh); if (!(rig.tip && rig.base)) { rig.tip = rig.glow.tip; rig.base = rig.glow.base; } } // named anchors in the weapon win over the measured blade
      const pt = p => { const o = new THREE.Object3D(); o.name = 'offhand'; o.position.set(...p); root.add(o); return o; };
      const oh = entry.offhand; // [node] | [point] | [start, end] of a handle segment: Object3Ds the left-arm IK reads
      if (oh?.node) rig.offhand = [findNode(root, oh.node)]; else if (oh?.point) rig.offhand = [pt(oh.point)]; else if (oh?.segment) rig.offhand = oh.segment.map(pt);
    }
    if (inst.fromBody) fbCache.set(key, inst);
    return inst;
  }
  // nodes of the hero model that are an equipment visual of this slot (the Knight's baked sword, helmet and cape) are hidden when another visual takes the slot
  function hideBaked(slot) {
    for (const e of Object.values(catalogue)) if (e.slot === slot) for (const p of e.parts) if (p.fromBody) setVisible(p.node, false);
  }
  const hidden = {}; // slot -> true: the visual stays attached but is not drawn (the helmet option)
  function show(inst) { for (const p of inst.parts) { if (inst.fromBody) setVisible(p.node.name, !hidden[inst.slot]); else p.node.visible = !hidden[inst.slot]; } }
  function activate(inst) {
    hideBaked(inst.slot);
    if (!inst.fromBody) for (const p of inst.parts) p.parent.add(p.node);
    show(inst); cur[inst.slot] = inst; onChange(inst.slot);
  }
  function remove(slot) {
    const inst = cur[slot]; if (!inst) return; cur[slot] = null;
    if (inst.fromBody) { for (const p of inst.parts) setVisible(p.node.name, false); onChange(slot); return; } // stays in the model: hidden, kept for a swap back
    for (const p of inst.parts) p.node.removeFromParent();
    dispose(inst); onChange(slot);
  }
  function dispose(inst) { // only what we created (see the top of the file)
    inst.rig?.glow?.dispose?.();
    for (const m of inst.own.mats) m.dispose(); for (const t of inst.own.texs) t.dispose(); for (const s of inst.own.skels) s.dispose();
    inst.own = { mats: [], texs: [], skels: [] };
  }

  const eq = {
    // Make `slot` show catalogue id (null = empty). Resolves when done; a later call for the same slot wins over one still loading. A failed load keeps the old visual.
    async equip(slot, id) {
      const tok = tokens[slot] = (tokens[slot] || 0) + 1;
      if (id == null) { remove(slot); hideBaked(slot); return true; }
      if (cur[slot]?.id === id) return true;
      if (catalogue[id]?.slot !== slot) { console.warn(`hero: "${id}" does not fit slot "${slot}"`); return false; }
      const why = unusable(catalogue[id], modelId, devgear); // no tuned fit for this hero / a dev visual without ?devgear: nothing is shown
      if (why) { if (why === 'fit' && !warned.has(id)) { warned.add(id); console.warn(`hero: "${id}" has no fit for ${modelId}, skipped`); } return false; }
      let inst; try { inst = await build(slot, id); } catch (e) { console.warn(`hero: equipment "${id}" failed (${e.message})`); return false; }
      if (tok !== tokens[slot]) { if (!inst.fromBody) dispose(inst); return false; }
      remove(slot); activate(inst); return true;
    },
    setHidden(slot, v) { hidden[slot] = !!v; if (cur[slot]) show(cur[slot]); }, // draw / do not draw the visual of a slot (kept on swaps)
    async set(slots) { await Promise.all(Object.entries(slots).map(([s, id]) => eq.equip(s, id))); },
    gear() { const o = {}; for (const [s, i] of Object.entries(cur)) if (i) o[s] = i.id; return o; },
    weapon: () => cur.weapon?.rig || null, // { glow, tip, base, offhand } of the current weapon (null: no weapon)
    entries: () => ['weapon', 'offhand'].map(s => cur[s]?.entry).filter(Boolean), // for hand states: the offhand item overrides the weapon's left hand
    entry: slot => cur[slot]?.entry || null,
  };
  return eq;
}
