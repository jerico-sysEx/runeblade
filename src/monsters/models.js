// GLB monster models (readiness step 7). loadModels(keys) loads once (model + animUrls clips) and createModelRig(key) clones synchronously.
// Catalogue: config.js MONSTER_MODELS. Rules: ./rules.js. Used by monsters.js for a type with VIS[type].model; the code builder / skeleton is the fallback.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MONSTER_MODELS } from '../config.js';
import { loadGltf } from '../fx/load.js';
import { toonify } from '../fx/toon.js';
import { validateModel, checkClips, keyNames, keySpeeds } from './rules.js';

const protos = {};
export const hasModel = key => !!protos[key];

export async function loadModels(keys) {
  await Promise.all([...new Set(keys)].filter(k => !protos[k]).map(async key => {
    try {
      const d = MONSTER_MODELS[key], bad = validateModel(d);
      if (bad.length) throw new Error('bad catalogue entry: ' + bad.join(', '));
      const gltf = await loadGltf(d.url), clips = [...gltf.animations];
      for (const u of d.animUrls || []) clips.push(...(await loadGltf(u)).animations); // tracks bind by bone name
      const { missing, dropped } = checkClips(d.clips, clips.map(c => c.name));
      if (missing.length) throw new Error('clips not found for: ' + missing.join(', '));
      const map = { ...d.clips };
      for (const r of dropped) { console.warn('monsters: model', key, 'has no clip for role', r); delete map[r]; }
      protos[key] = { d, gltf, clips, map, names: keyNames(map), spd: keySpeeds(map, d.speed) };
    } catch (e) { console.warn('monsters: model', key, 'failed to load:', e.message); }
  }));
}

// Returns { root, scene, mixer, clips, aura: null, names, spd } or null when the model did not load. names / spd: play() key -> clip name / timeScale (rules.js).
export function createModelRig(key) {
  const P = protos[key]; if (!P) return null;
  const { d } = P, scene = SkeletonUtils.clone(P.gltf.scene);
  toonify(scene, { outline: d.outline ?? 0.03, inputs: 'gltf' });
  const root = new THREE.Group(); root.add(scene); scene.scale.setScalar(d.scale); scene.rotation.y = d.yaw || 0;
  return { root, scene, mixer: new THREE.AnimationMixer(scene), clips: P.clips, aura: null, names: P.names, spd: P.spd };
}
