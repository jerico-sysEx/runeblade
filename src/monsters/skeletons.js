// Recolored KayKit skeletons for the Ruins (ported from concepts/monsters.js).
// loadSkeletons(types) loads and recolors once; createSkeletonRig(type) clones synchronously.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { recolorTexture, glowSprite } from '../fx/toon.js';
import { finish } from './builders.js';

const BASE = new URL('../../assets/kaykit/skeletons/', import.meta.url).href;
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
// Split .gltf weapons hung in headless Chrome when the loader fetched .bin/.png itself, so their parts go in as blob URLs.
async function loadSplit(url) {
  const base = url.slice(0, url.lastIndexOf('/') + 1), j = await (await fetch(url)).json();
  const blob = async u => URL.createObjectURL(await (await fetch(base + u)).blob());
  for (const b of j.buffers || []) b.uri = await blob(b.uri);
  for (const im of j.images || []) im.uri = await blob(im.uri);
  return loader.parseAsync(JSON.stringify(j), '');
}
const load = url => { if (!cache.has(url)) cache.set(url, url.endsWith('.gltf') ? loadSplit(url) : loader.loadAsync(url)); return cache.get(url); };

function rgbToHsl(r, g, b) { const o = {}; new THREE.Color(r / 255, g / 255, b / 255).getHSL(o); return { h: o.h * 360, s: o.s, l: o.l }; }
function hslToRgb(h, s, l) { const c = new THREE.Color().setHSL(((h % 360) + 360) % 360 / 360, s, l); return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)]; }
function tintFn({ dh = 0, ms = 1, ml = 1, cloth = null }) {
  return (r, g, b) => {
    const c = rgbToHsl(r, g, b);
    if (cloth && c.s > 0.22) return hslToRgb(cloth.h, Math.min(1, c.s * cloth.s), Math.min(0.9, c.l * cloth.l));
    return hslToRgb(c.h + dh, Math.min(1, c.s * ms), Math.min(0.95, c.l * ml));
  };
}

export const SK = {
  graveThrall: { file: 'Skeleton_Minion', tint: { dh: 18, ms: 0.45, ml: 0.82, cloth: { h: 160, s: 0.7, l: 0.6 } }, eye: 0x7dffb0, scale: 1.2 },
  hexCaller:   { file: 'Skeleton_Mage', tint: { dh: 0, ms: 0.9, ml: 0.95, cloth: { h: 270, s: 0.55, l: 0.85 } }, eye: 0xc58bff, weapon: 'Skeleton_Staff', scale: 1.2 },
  boneGuard:   { file: 'Skeleton_Warrior', tint: { dh: -8, ms: 0.6, ml: 0.9, cloth: { h: 28, s: 0.9, l: 0.78 } }, eye: 0xffa24a, weapon: 'Skeleton_Blade', scale: 1.2 },
  graveKnight: { file: 'Skeleton_Warrior', tint: { dh: -10, ms: 0.35, ml: 0.42, cloth: { h: 352, s: 0.55, l: 0.3 } }, eye: 0xff2a2a, weapon: 'Skeleton_Axe', scale: 1.95, runes: true },
};

const protos = {};
let auraTex = null;
export const hasSkeleton = type => !!protos[type];

export async function loadSkeletons(types) {
  await Promise.all(types.filter(t => SK[t]).map(async type => {
    try {
      const d = SK[type], fn = tintFn(d.tint), maps = new Map();
      const recol = map => { if (!maps.has(map)) maps.set(map, recolorTexture(map, fn)); return maps.get(map); };
      const body = await load(BASE + d.file + '.glb');
      const weapon = d.weapon ? await load(BASE + d.weapon + '.gltf') : null;
      const wmaps = new Map();
      if (weapon) weapon.scene.traverse(o => { if (o.isMesh && o.material.map) wmaps.set(o.material.map, recol(o.material.map)); });
      body.scene.traverse(o => { if (o.isMesh && !/Eyes/.test(o.name) && o.material.map) recol(o.material.map); });
      protos[type] = { d, body, weapon, maps, wmaps };
    } catch (e) { console.warn('monsters: skeleton', type, 'failed to load:', e.message); }
  }));
}

function makeAura() {
  if (!auraTex) {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    const x = c.getContext('2d'), P = Math.PI;
    const gr = x.createRadialGradient(128, 128, 20, 128, 128, 128); gr.addColorStop(0, 'rgba(255,40,30,0.55)'); gr.addColorStop(0.7, 'rgba(200,20,40,0.3)'); gr.addColorStop(1, 'rgba(120,0,40,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
    x.strokeStyle = 'rgba(255,120,90,0.95)'; x.lineWidth = 5; x.beginPath(); x.arc(128, 128, 96, 0, P * 2); x.stroke();
    x.lineWidth = 3; x.beginPath(); x.arc(128, 128, 72, 0, P * 2); x.stroke();
    for (let i = 0; i < 8; i++) { const an = i * P / 4; x.beginPath(); x.moveTo(128 + Math.cos(an) * 72, 128 + Math.sin(an) * 72); x.lineTo(128 + Math.cos(an + 0.4) * 96, 128 + Math.sin(an + 0.4) * 96); x.lineTo(128 + Math.cos(an - 0.1) * 112, 128 + Math.sin(an - 0.1) * 112); x.stroke(); }
    auraTex = new THREE.CanvasTexture(c);
  }
  const aura = new THREE.Mesh(new THREE.CircleGeometry(2.9, 48), new THREE.MeshBasicMaterial({ map: auraTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  aura.rotation.x = -Math.PI / 2; aura.position.y = 0.03;
  return aura;
}

// Returns { root, scene, mixer, clips, aura } or null when the type did not load.
export function createSkeletonRig(type) {
  const P = protos[type]; if (!P) return null;
  const { d } = P, scene = SkeletonUtils.clone(P.body.scene), eyes = [];
  scene.traverse(o => {
    if (!o.isMesh) return;
    if (/Eyes/.test(o.name)) { o.material = new THREE.MeshStandardMaterial({ color: d.eye }); o.userData.glow = true; eyes.push(o); }
    else { o.material = o.material.clone(); if (o.material.map) o.material.map = P.maps.get(o.material.map) || o.material.map; }
  });
  if (P.weapon) {
    const w = SkeletonUtils.clone(P.weapon.scene);
    w.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); if (o.material.map) o.material.map = P.wmaps.get(o.material.map) || o.material.map; } });
    const slot = scene.getObjectByName('handslotr') || scene.getObjectByName('handslot.r');
    if (slot) slot.add(w); else console.warn('monsters: no hand slot on', d.file);
  }
  finish(scene, { outline: 0.02 });
  const root = new THREE.Group(); root.add(scene); scene.scale.setScalar(d.scale);
  let aura = null;
  if (d.runes) {
    root.updateMatrixWorld(true);
    const head = scene.getObjectByName('head') || scene.getObjectByName('Head');
    for (const e of eyes) {
      e.geometry.computeBoundingBox(); const c = e.geometry.boundingBox.getCenter(new THREE.Vector3()).applyMatrix4(e.matrixWorld);
      const s = glowSprite(0xff2a2a, 0.55 * d.scale);
      if (head) { const ws = new THREE.Vector3().setFromMatrixScale(head.matrixWorld); head.worldToLocal(c); s.position.copy(c); s.scale.setScalar(0.55 * d.scale / ws.x); head.add(s); }
    }
    aura = makeAura(); root.add(aura);
  }
  return { root, scene, mixer: new THREE.AnimationMixer(scene), clips: P.body.animations, aura };
}
