// World: one seamless 300 x 300 m map (Sunmeadow Fields, Mossveil Wood, Emberfall Ruins).
// Data (heightfield, layout, colliders, zones) comes from world/data.js; this file builds the meshes,
// the per-area mood (fog, light), the animated fx and the waystones. Contract: src/CONTRACT.md (game.world).
import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadGltf } from './fx/load.js';
import { toonRamp, glowTexture } from './fx/toon.js';
import { createWorldData, smooth, RNG, CAMP_O, HALF, SIZE } from './world/data.js';

const NAT = new URL('../assets/kaykit/nature/', import.meta.url).href, RUI = new URL('../assets/kaykit/ruins/', import.meta.url).href;
const CH = 50, NC = SIZE / CH; // decoration / terrain chunk size and count per side

// model key -> file, outline (world metres, 0 = none), casts shadow
const MODELS = {
  treeA: [NAT + 'tree_single_A.gltf', 0.02, true], treeB: [NAT + 'tree_single_B.gltf', 0.02, true],
  treesSmallA: [NAT + 'trees_A_small.gltf', 0.02, true], treesMedB: [NAT + 'trees_B_medium.gltf', 0.02, true],
  rockA: [NAT + 'rock_single_A.gltf', 0, true], rockC: [NAT + 'rock_single_C.gltf', 0, true], rockE: [NAT + 'rock_single_E.gltf', 0, true],
  arch: [RUI + 'arch.gltf', 0.02, true], gate: [RUI + 'arch_gate.gltf', 0.02, true], pillar: [RUI + 'pillar.gltf', 0.02, true],
  postLantern: [RUI + 'post_lantern.gltf', 0.02, true], pathTile: [RUI + 'path_A.gltf', 0, false],
  gravestone: [RUI + 'gravestone.gltf', 0, true], graveA: [RUI + 'grave_A.gltf', 0, true], graveBroken: [RUI + 'grave_A_destroyed.gltf', 0, true],
  fenceBroken: [RUI + 'fence_broken.gltf', 0, true], fencePillar: [RUI + 'fence_pillar_broken.gltf', 0, true],
  shrine: [RUI + 'shrine.gltf', 0.02, true], candles: [RUI + 'shrine_candles.gltf', 0.02, true], lanternStanding: [RUI + 'lantern_standing.gltf', 0, true],
  deadL: [RUI + 'tree_dead_large.gltf', 0.02, true], deadM: [RUI + 'tree_dead_medium.gltf', 0.02, true], deadS: [RUI + 'tree_dead_small.gltf', 0, true],
  bone: [RUI + 'bone_A.gltf', 0, false], skull: [RUI + 'skull.gltf', 0, false], ribcage: [RUI + 'ribcage.gltf', 0, false],
};
const NO_TINT = new Set(['bone', 'skull', 'ribcage']);
const TINT = { m: 0xffffff, f: 0x93c7b4, r: 0xc8c2dc, r2: 0xc9b0c4 };
const ROCK_TINT = { m: 0xffffff, f: 0x8fbf9c };
const OUTLINE_COL = { meadow: 0x25331c, forest: 0x0a1c1a, ruins: 0x140a18 };

// per-area mood (from the approved concept)
const MOOD = {
  meadow: { fog: 0xbfe3f2, near: 26, far: 70, sun: 0xfff0cf, sunI: 2.0, sky: 0xd2ebff, ground: 0x78a050, hemiI: 0.95, bloom: 0.3, off: [9, 16, 7] },
  forest: { fog: 0x12302e, near: 14, far: 50, sun: 0xffedc8, sunI: 2.4, sky: 0x8fc8b8, ground: 0x1c3028, hemiI: 1.45, bloom: 0.8, off: [7, 18, 9] },
  ruins:  { fog: 0x5e3550, near: 10, far: 44, sun: 0xff9055, sunI: 1.7, sky: 0xa09ae8, ground: 0x5a3a60, hemiI: 1.2, bloom: 0.8, off: [-14, 9, -10] },
};
for (const m of Object.values(MOOD)) for (const k of ['fog', 'sun', 'sky', 'ground']) m[k] = new THREE.Color(m[k]);

const D = new THREE.Object3D(), M4 = new THREE.Matrix4(), TC = new THREE.Color(), V3 = new THREE.Vector3();
const toonMats = new Map();
const toonMat = (color, map) => { const k = color + ':' + (map ? map.uuid : ''); let m = toonMats.get(k); if (!m) toonMats.set(k, m = new THREE.MeshToonMaterial({ color, map: map || null, gradientMap: toonRamp() })); return m; };
const outMats = new Map();
function outlineMat(w, color) { // width in object space (before instance scale)
  const k = w.toFixed(4) + ':' + color; let m = outMats.get(k);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
    m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(normal) * ${w.toFixed(4)};`); };
    m.customProgramCacheKey = () => 'rbw' + w.toFixed(4);
    outMats.set(k, m);
  }
  return m;
}

// colour a geometry with one vertex colour, drop uv, make non-indexed (so parts can be merged)
function paint(geo, hex) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone(); g.deleteAttribute('uv');
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
}
const merged = list => mergeGeometries(list);

// procedural ground cover geometries
const GEO = {};
function buildGeos() {
  const cone = (h, w, rx, rz) => { const c = new THREE.ConeGeometry(w, h, 3, 1); c.translate(0, h / 2, 0); c.rotateX(rx); c.rotateZ(rz); return paint(c, 0xffffff); };
  const tuft = (h, w) => merged([cone(h, w, 0, 0), cone(h, w, 0.35, 0.2), cone(h, w, -0.3, -0.35)]);
  GEO.tuft = { m: tuft(0.42, 0.075), f: tuft(0.7, 0.11), r: tuft(0.55, 0.09) };
  GEO.bush = paint(new THREE.IcosahedronGeometry(0.55, 1), 0xffffff);
  GEO.log = paint(new THREE.CylinderGeometry(0.34, 0.38, 5, 7).rotateZ(Math.PI / 2), 0x6a4a35);
  GEO.stump = paint(new THREE.CylinderGeometry(0.5, 0.65, 0.7, 7).translate(0, 0.25, 0), 0x6a4a35);
  const stem = paint(new THREE.CylinderGeometry(0.07, 0.11, 0.34, 6).translate(0, 0.17, 0), 0xf1e7d0);
  const cap = paint(new THREE.SphereGeometry(0.3, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.3, 0), 0xffffff);
  GEO.mush = merged([stem, cap]);
  GEO.glowMush = merged([paint(new THREE.CylinderGeometry(0.07, 0.11, 0.34, 6).translate(0, 0.17, 0), 0xcdeee6), paint(new THREE.SphereGeometry(0.3, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.3, 0), 0x7dffe6)]);
  GEO.flower = merged([paint(new THREE.CylinderGeometry(0.012, 0.016, 0.34, 4).translate(0, 0.17, 0), 0x3f8f3a), paint(new THREE.IcosahedronGeometry(0.1, 0).translate(0, 0.37, 0), 0xffffff)]);
}
const PROC = { // key -> [geometry getter, material, casts shadow]
  tuft: [it => GEO.tuft[it.g], 'vc', false], bush: [() => GEO.bush, 'vc', true], log: [() => GEO.log, 'vc', true], stump: [() => GEO.stump, 'vc', true],
  mush: [() => GEO.mush, 'vc', false], glowMush: [() => GEO.glowMush, 'glow', false], flower: [() => GEO.flower, 'vc', false],
};

export async function init(game) {
  const t0 = performance.now();
  const q = new URLSearchParams(location.search);
  const data = createWorldData(), L = data._;
  const scene = game.scene, renderer = game.renderer, before = new Set(scene.children);
  const debug = q.has('debug');
  const at = q.get('at')?.split(',').map(Number);
  const dbgFocus = at && at.length >= 2 && !isNaN(at[0]) && !isNaN(at[1]) ? { x: at[0], z: at[1], d: at[2] || 13 } : null;
  buildGeos();

  // ---------- lights, fog ----------
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  { const c = sun.shadow.camera; c.left = -16; c.right = 16; c.top = 16; c.bottom = -16; c.near = 1; c.far = 70; sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; }
  scene.add(hemi, sun, sun.target);
  scene.fog = new THREE.Fog(0xffffff, 26, 70); scene.background = new THREE.Color(0xbfe3f2);
  const bloomPass = game.composer?.passes?.find(p => p.strength !== undefined && p.radius !== undefined && p.threshold !== undefined);

  // ---------- models ----------
  const used = new Set(Object.keys(L.items).filter(k => MODELS[k]));
  const mdl = {};
  await Promise.all([...used].map(async k => {
    const gltf = await loadGltf(MODELS[k][0]); gltf.scene.updateMatrixWorld(true);
    const meshes = []; gltf.scene.traverse(o => o.isMesh && meshes.push({ geo: o.geometry, map: o.material.map, m: o.matrixWorld.clone() }));
    mdl[k] = meshes;
  }));
  // lantern bulb centre (model space) for glow points
  const lampLocal = new THREE.Vector3();
  { const m0 = mdl.postLantern?.[0]; if (m0) { m0.geo.computeBoundingBox(); m0.geo.boundingBox.getCenter(lampLocal).applyMatrix4(m0.m); } }
  const lampWorld = (it) => { const c = Math.cos(it.r), s = Math.sin(it.r), sc = it.sx; return [it.x + (lampLocal.x * c + lampLocal.z * s) * sc, it.y + lampLocal.y * sc, it.z + (-lampLocal.x * s + lampLocal.z * c) * sc]; };

  // ---------- chunks: terrain + decoration ----------
  const chunks = [];
  const cellOf = v => Math.min(NC - 1, Math.max(0, Math.floor((v + HALF) / CH)));
  const buckets = Array.from({ length: NC * NC }, () => new Map()); // chunk -> (key|g -> items)
  for (const [key, list] of Object.entries(L.items)) for (const it of list) {
    const b = buckets[cellOf(it.z) * NC + cellOf(it.x)], bk = key + '|' + (it.g || ''); let a = b.get(bk); if (!a) b.set(bk, a = []); a.push(it);
  }
  const avgS = {}; // outline width per model bucket (world metres / mean scale)
  for (const [key, list] of Object.entries(L.items)) if (MODELS[key]?.[1]) { for (const g of new Set(list.map(i => i.g || ''))) { const sub = list.filter(i => (i.g || '') === g); avgS[key + '|' + g] = sub.reduce((a, i) => a + i.sx, 0) / sub.length; } }

  const terrainMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() });
  const SEG = CH, VN = SEG + 1, idx = new Uint32Array(SEG * SEG * 6);
  for (let j = 0, k = 0; j < SEG; j++) for (let i = 0; i < SEG; i++) { const a = j * VN + i; idx.set([a, a + VN, a + 1, a + 1, a + VN, a + VN + 1], k); k += 6; }
  const col3 = [0, 0, 0], hsl = {};
  const setMat = (im, i, it, extra) => {
    D.position.set(it.x, it.y, it.z); D.rotation.set(it.tx || 0, it.r, it.tz || 0); D.scale.set(it.sx, it.sy, it.sz); D.updateMatrix();
    if (extra) M4.multiplyMatrices(D.matrix, extra); else M4.copy(D.matrix); im.setMatrixAt(i, M4);
  };
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const vcMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() });
  const SRGB = THREE.SRGBColorSpace;

  for (let cj = 0; cj < NC; cj++) for (let ci = 0; ci < NC; ci++) {
    const x0 = ci * CH - HALF, z0 = cj * CH - HALF, cx = x0 + CH / 2, cz = z0 + CH / 2;
    const group = new THREE.Group(); scene.add(group);
    const area = cz < -50 ? 'ruins' : cz > 50 ? 'meadow' : 'forest';
    // terrain
    const pos = new Float32Array(VN * VN * 3), nor = new Float32Array(VN * VN * 3), col = new Float32Array(VN * VN * 3);
    for (let j = 0; j < VN; j++) for (let i = 0; i < VN; i++) {
      const x = x0 + i, z = z0 + j, y = data.heightAt(x, z), k = (j * VN + i) * 3;
      pos[k] = x; pos[k + 1] = y; pos[k + 2] = z;
      const hx = data.heightAt(x + 1, z) - data.heightAt(x - 1, z), hz = data.heightAt(x, z + 1) - data.heightAt(x, z - 1), l = Math.hypot(hx, 2, hz);
      nor[k] = -hx / l; nor[k + 1] = 2 / l; nor[k + 2] = -hz / l;
      L.groundColor(x, z, y, L.pathDist(x, z), col3); col[k] = col3[0]; col[k + 1] = col3[1]; col[k + 2] = col3[2];
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); tg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); tg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    tg.setIndex(new THREE.BufferAttribute(idx, 1)); tg.computeBoundingSphere(); tg.computeBoundingBox();
    const tm = new THREE.Mesh(tg, terrainMat); tm.receiveShadow = true; group.add(tm);
    // decoration
    for (const [bk, list] of buckets[cj * NC + ci]) {
      const [key, g] = bk.split('|');
      if (MODELS[key]) {
        const [, ow, cast] = MODELS[key], tint = NO_TINT.has(key) ? 0xffffff : key.startsWith('rock') ? (ROCK_TINT[g] ?? 0xffffff) : (TINT[g] ?? 0xffffff);
        for (const part of mdl[key]) {
          const im = new THREE.InstancedMesh(part.geo, toonMat(tint, part.map), list.length);
          list.forEach((it, i) => setMat(im, i, it, part.m)); im.castShadow = cast; im.receiveShadow = true; im.instanceMatrix.needsUpdate = true; group.add(im);
          if (ow) { const om = new THREE.InstancedMesh(part.geo, outlineMat(ow / avgS[bk], OUTLINE_COL[area]), list.length); om.instanceMatrix = im.instanceMatrix; group.add(om); }
        }
      } else if (PROC[key]) {
        const [gf, mt, cast] = PROC[key];
        const im = new THREE.InstancedMesh(gf(list[0]), mt === 'glow' ? glowMat : vcMat, list.length);
        list.forEach((it, i) => {
          setMat(im, i, it);
          if (it.hsl) TC.setHSL(it.hsl[0], Math.min(1, Math.max(0, it.hsl[1])), Math.min(1, Math.max(0, it.hsl[2])));
          else if (it.color) TC.setRGB(it.color[0], it.color[1], it.color[2], SRGB); else TC.setRGB(1, 1, 1);
          im.setColorAt(i, TC);
        });
        im.castShadow = cast; im.receiveShadow = true; group.add(im);
      }
    }
    chunks.push({ group, x0, z0, x1: x0 + CH, z1: z0 + CH });
  }

  // ---------- camp (baked: 1 toon mesh + 1 outline mesh) ----------
  const campY = data.heightAt(CAMP_O.x, CAMP_O.z) + 0.02;
  const campRoot = new THREE.Group(); campRoot.position.set(CAMP_O.x, campY, CAMP_O.z); scene.add(campRoot);
  const flames = [], campFx = {};
  {
    const parts = [], root = new THREE.Group();
    const part = (parent, geo, color, ow, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.userData = { color, ow }; parent.add(o); parts.push(o); return o; };
    const tri = k => { const s = new THREE.Shape(); s.moveTo(-1.5 * k, 0); s.lineTo(1.5 * k, 0); s.lineTo(0, 2.3 * k); s.closePath(); return s; };
    const tent = new THREE.Group(); tent.position.set(4.8, 0, -3.4); tent.rotation.y = Math.atan2(-4.8, 3.4) + 0.15; root.add(tent);
    part(tent, new THREE.ExtrudeGeometry(tri(1), { depth: 3.2, bevelEnabled: false }).translate(0, 0, -1.6), 0xeadcb0, 0.04);
    for (const z of [-0.8, 0.8]) part(tent, new THREE.ExtrudeGeometry(tri(1.025), { depth: 0.55, bevelEnabled: false }).translate(0, -0.03, z - 0.275), 0xc9452f, 0);
    { const s = new THREE.Shape(); s.moveTo(-0.62, 0); s.lineTo(0.62, 0); s.lineTo(0, 1.55); s.closePath(); part(tent, new THREE.ShapeGeometry(s).translate(0, 0, 1.62), 0x2b1d18, 0); }
    part(tent, new THREE.CylinderGeometry(0.05, 0.05, 3.9, 6).rotateX(Math.PI / 2), 0x6b4a2e, 0, 0, 2.3, 0);
    { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.9, 0.18); s.lineTo(0, 0.5); s.closePath();
      const flag = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: 0xd8402f, side: THREE.DoubleSide })); flag.rotation.y = Math.PI / 2; flag.position.set(0, 2.15, 1.9); tent.add(flag); campFx.flagSrc = flag; }
    for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; part(root, new THREE.DodecahedronGeometry(0.26 + (i % 3) * 0.03, 0), 0x8d929e, 0.025, Math.cos(a) * 0.8, 0.12, Math.sin(a) * 0.8, i, i * 2, 0); }
    for (let i = 0; i < 3; i++) { const lg = new THREE.Group(); lg.rotation.y = i * 2.1; lg.position.y = 0.2; root.add(lg); part(lg, new THREE.CylinderGeometry(0.1, 0.1, 1.1, 6).rotateZ(Math.PI / 2 - 0.35), 0x4d3322, 0); }
    const crate = (x, z, y, ry, s = 1) => { const c = new THREE.Group(); c.position.set(x, y + 0.45 * s, z); c.rotation.y = ry; root.add(c); part(c, new THREE.BoxGeometry(0.9 * s, 0.9 * s, 0.9 * s), 0xb47b40, 0.03); for (const dy of [-0.3, 0.3]) part(c, new THREE.BoxGeometry(0.95 * s, 0.1 * s, 0.95 * s), 0x70472a, 0, 0, dy * s, 0); };
    crate(3.4, 2.4, 0, 0.3); crate(4.5, 2.9, 0, -0.2, 0.85); crate(3.7, 2.55, 0.9, 0.9, 0.75);
    const log = (x, y, z, ry, len, r) => part(root, new THREE.CylinderGeometry(r, r, len, 8).rotateZ(Math.PI / 2), 0x7a5232, 0.03, x, y, z, 0, ry, 0);
    log(-1.9, 0.24, 1.1, 0.6, 1.7, 0.24); log(1.7, 0.24, 1.7, -0.5, 1.5, 0.24); log(-0.8, 0.24, 2.0, 0.2, 1.3, 0.24);
    for (let i = 0; i < 6; i++) log(6.6, 0.17 + (i > 2 ? 0.3 : 0), 0.2 + (i % 3) * 0.4, 1.57, 1.3, 0.17);
    root.updateMatrixWorld(true);
    const tg = [], og = [];
    for (const p of parts) {
      let g = p.geometry; const mw = p.matrixWorld;
      let a = g.index ? g.toNonIndexed() : g.clone(); a.deleteAttribute('uv'); a = paint(a, p.userData.color); a.applyMatrix4(mw); tg.push(a);
      if (p.userData.ow) {
        let s = g.clone(); s.deleteAttribute('normal'); s.deleteAttribute('uv'); s = mergeVertices(s, 1e-3); s.computeVertexNormals(); s.applyMatrix4(mw);
        const P = s.attributes.position, N = s.attributes.normal; for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) + N.getX(i) * p.userData.ow, P.getY(i) + N.getY(i) * p.userData.ow, P.getZ(i) + N.getZ(i) * p.userData.ow);
        s = s.index ? s.toNonIndexed() : s; s.deleteAttribute('normal'); s.deleteAttribute('uv'); s.deleteAttribute('color'); og.push(s);
      }
    }
    const body = new THREE.Mesh(mergeGeometries(tg), new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp(), side: THREE.DoubleSide })); body.castShadow = body.receiveShadow = true; campRoot.add(body);
    campRoot.add(new THREE.Mesh(mergeGeometries(og), new THREE.MeshBasicMaterial({ color: OUTLINE_COL.meadow, side: THREE.BackSide })));
    // the flag is not baked: place it in camp space
    const flagMesh = new THREE.Mesh(campFx.flagSrc.geometry, campFx.flagSrc.material); campFx.flagSrc.matrixWorld.decompose(flagMesh.position, flagMesh.quaternion, flagMesh.scale); campRoot.add(flagMesh);
  }
  // flames, glow, light, sparks
  const gt = glowTexture();
  const flameGroup = new THREE.Group(); flameGroup.position.y = 0.2; campRoot.add(flameGroup);
  [[0.42, 1.25, 0xff7a1a], [0.3, 1.55, 0xffb02e], [0.17, 1.2, 0xfff0a0]].forEach(([r, h, c], i) => {
    const f = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7, 1).translate(0, h / 2, 0), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.92 })); f.userData = { ph: i * 1.7 }; flameGroup.add(f); flames.push(f);
  });
  const fireGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, color: 0xff8a2a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.6 })); fireGlow.scale.setScalar(5); fireGlow.position.y = 0.9; campRoot.add(fireGlow);
  const fireLight = new THREE.PointLight(0xff8a3c, 28, 18, 2); fireLight.position.set(CAMP_O.x, campY + 1.1, CAMP_O.z); scene.add(fireLight);
  const sparkN = 26, sparks = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(sparkN * 3), 3)), new THREE.PointsMaterial({ map: gt, color: 0xffc06a, size: 0.22, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sparks.frustumCulled = false; campRoot.add(sparks);
  const sp = Array.from({ length: sparkN }, () => ({ a: Math.random() * 6.28, r: Math.random() * 0.4, p: Math.random() }));
  const campLamp = L.items.postLantern.find(i => i.camp), cl = lampWorld(campLamp);
  const lampGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, color: 0xffc070, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 })); lampGlow.scale.setScalar(3.2); lampGlow.position.set(cl[0], cl[1], cl[2]); scene.add(lampGlow);
  const lampLight = new THREE.PointLight(0xffb060, 9, 10, 2); lampLight.position.set(cl[0], cl[1], cl[2]); scene.add(lampLight);

  // ---------- global additive fx (one draw call each) ----------
  const points = (n, color, size, opacity) => { const p = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)), new THREE.PointsMaterial({ map: gt, color, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending })); p.frustumCulled = false; scene.add(p); return p; };
  // lantern glow points (ruins lanterns, candles)
  const lampPts = L.lamps.map(l => Array.isArray(l) ? l : lampWorld(l.post));
  const lamps = points(lampPts.length, 0xffa650, 3.4, 0.85); lampPts.forEach((p, i) => lamps.geometry.attributes.position.setXYZ(i, ...p));
  // lantern pools
  { const pg = new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), im = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ map: gt, color: 0xff4a00, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending }), L.pools.length);
    L.pools.forEach((p, i) => { D.position.set(p.x, data.heightAt(p.x, p.z) + 0.12, p.z); D.rotation.set(0, 0, 0); D.scale.setScalar(p.s); D.updateMatrix(); im.setMatrixAt(i, D.matrix); }); im.frustumCulled = false; scene.add(im); campFx.pools = im; }
  // glow mushroom halos
  const halo = points(L.glowPts.length, 0x4dffd8, 2.4, 0.55); L.glowPts.forEach((p, i) => halo.geometry.attributes.position.setXYZ(i, ...p));
  // light shafts
  let shafts;
  { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const g = c.getContext('2d'), id = g.createImageData(64, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) { const u = x / 63, w = Math.sin(Math.PI * u) ** 2, v = y / 127, a = w * w * Math.min(1, v * 3) * (1 - v * 0.5), i = (y * 64 + x) * 4; id.data[i] = id.data[i + 1] = id.data[i + 2] = 255; id.data[i + 3] = a * 255; }
    g.putImageData(id, 0, 0);
    const pg = new THREE.PlaneGeometry(1.2, 22).translate(0, 11, 0);
    shafts = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), color: 0xffe9b0, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), L.shafts.length);
    L.shafts.forEach((s, i) => { D.position.set(s.x, s.y, s.z); D.rotation.set(0, 0, 0.45); D.scale.setScalar(s.s); D.updateMatrix(); shafts.setMatrixAt(i, D.matrix); }); shafts.frustumCulled = false; scene.add(shafts); }
  // low fog patches (ruins)
  const rng = RNG(99), NF = 22;
  const fogPatches = new THREE.InstancedMesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: gt, color: 0xc7a4d4, transparent: true, opacity: 0.2, depthWrite: false }), NF); fogPatches.frustumCulled = false; scene.add(fogPatches);
  const fp = Array.from({ length: NF }, () => ({ x: (rng() - 0.5) * 220, z: -50 - rng() * 80, sp: 0.2 + rng() * 0.4, s: 0.9 + rng() * 1.1, ph: rng() * 6 }));
  // fireflies and embers move in a box around the focus
  const FFN = 170, ff = points(FFN, 0xf0ff80, 0.95, 0.9), fb = Array.from({ length: FFN }, () => ({ x: rng() * 56, z: rng() * 56, y: 0.8 + rng() * 3.2, a: rng() * 6, b: 0.4 + rng() }));
  const EMN = 80, em = points(EMN, 0xff7a3a, 0.4, 0.8), eb = Array.from({ length: EMN }, () => ({ x: rng() * 60, z: rng() * 60, p: rng(), sp: 0.04 + rng() * 0.05, a: rng() * 6 }));

  // ---------- waystones (original rune stones) ----------
  const runeTex = (() => { const c = document.createElement('canvas'); c.width = 96; c.height = 192; const g = c.getContext('2d'); g.lineCap = g.lineJoin = 'round';
    const glyph = (w, col) => { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); g.moveTo(48, 20); g.lineTo(48, 172); g.moveTo(48, 36); g.lineTo(76, 66); g.lineTo(48, 96); g.moveTo(48, 96); g.lineTo(22, 128); g.moveTo(48, 118); g.lineTo(76, 150); g.stroke(); };
    g.shadowColor = '#ff2a1a'; g.shadowBlur = 18; glyph(11, '#ff3a22'); g.shadowBlur = 8; glyph(5, '#ffd36a'); return new THREE.CanvasTexture(c); })();
  const stoneGeo = paint(new THREE.CylinderGeometry(0.42, 0.62, 2.4, 4, 1).rotateY(Math.PI / 4).translate(0, 1.2, 0), 0x7d8794);
  const baseGeo = paint(new THREE.CylinderGeometry(0.95, 1.05, 0.25, 8).translate(0, 0.125, 0), 0x565c68);
  const capGeo = paint(new THREE.ConeGeometry(0.5, 0.45, 4).rotateY(Math.PI / 4).translate(0, 2.62, 0), 0x6c7482);
  const stoneBody = merged([stoneGeo, baseGeo, capGeo]);
  const stoneOl = (() => { let s = stoneBody.clone(); s.deleteAttribute('color'); s.deleteAttribute('normal'); s = mergeVertices(s, 1e-3); s.computeVertexNormals(); const P = s.attributes.position, N = s.attributes.normal; for (let i = 0; i < P.count; i++) P.setXYZ(i, P.getX(i) + N.getX(i) * 0.045, P.getY(i) + N.getY(i) * 0.045, P.getZ(i) + N.getZ(i) * 0.045); s = s.toNonIndexed(); s.deleteAttribute('normal'); s.deleteAttribute('uv'); return s; })();
  const stoneMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() }), stoneOlMat = new THREE.MeshBasicMaterial({ color: 0x14121a, side: THREE.BackSide });
  const unlocked = new Set(game.progress?.waystones?.() || ['camp']);
  const waystones = data.waystones.map(w => {
    const gr = new THREE.Group(), y = data.heightAt(w.x, w.z); gr.position.set(w.x, y, w.z); gr.rotation.y = 0.25; scene.add(gr);
    const body = new THREE.Mesh(stoneBody, stoneMat); body.castShadow = body.receiveShadow = true; gr.add(body); gr.add(new THREE.Mesh(stoneOl, stoneOlMat));
    const rm = new THREE.MeshBasicMaterial({ map: runeTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const rune = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.24), rm); rune.position.set(0, 1.4, 0.4); gr.add(rune);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, color: 0xff6a30, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); glow.scale.setScalar(3.4); glow.position.set(0, 1.5, 0.6); gr.add(glow);
    return { ...w, group: gr, rm, glow, flare: 0 };
  });
  game.on('waystoneUnlocked', e => { unlocked.add(e.id); const w = waystones.find(s => s.id === e.id); if (w) w.flare = 1.2; });

  // ---------- world object ----------
  // sun shadow map size (0 = no shadows); a new size frees the old map. renderer.shadowMap.enabled stays on.
  const setShadowQuality = size => {
    sun.castShadow = size > 0;
    if (size > 0 && sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  };
  game.world = { size: SIZE, heightAt: data.heightAt, areaAt: data.areaAt, camp: data.camp, colliders: data.colliders, blocked: data.blocked, spawnZones: data.spawnZones, bossSpots: data.bossSpots, paths: data.paths, waystones: data.waystones, setShadowQuality };
  if (debug) window.__game = game;
  // debug: ?at=x,z moves the hero there once everything is loaded (and looks there when there is no hero)
  if (dbgFocus) game.on('ready', () => { const h = game.hero; if (h?.pos) { h.pos.set(dbgFocus.x, data.heightAt(dbgFocus.x, dbgFocus.z), dbgFocus.z); game.cam?.update?.(0, true); } });

  // ---------- update ----------
  const wgt = { m: 0, f: 1, r: 0 }, fogC = new THREE.Color(), campFocus = { x: data.camp.x, z: data.camp.z };
  const addC = (out, c, a) => { if (a > 0) { out.r += c.r * a; out.g += c.g * a; out.b += c.b * a; } };
  const mixC = (key, out) => { out.setRGB(0, 0, 0); addC(out, MOOD.meadow[key], wgt.m); addC(out, MOOD.forest[key], wgt.f); addC(out, MOOD.ruins[key], wgt.r); return out; };
  const mixN = key => MOOD.meadow[key] * wgt.m + MOOD.forest[key] * wgt.f + MOOD.ruins[key] * wgt.r;
  const camLook = new THREE.Vector3();
  let dbgT = 0, fx = { x: data.camp.x, z: data.camp.z }, campNear = true;
  const focO = { x: 0, z: 0 };

  function update(dt, t) {
    const hp = game.hero?.pos, src = hp || dbgFocus || campFocus, foc = focO; foc.x = src.x; foc.z = src.z;
    const fy = data.heightAt(foc.x, foc.z); fx = foc;
    if (!game.hero) { // no hero yet (debug / other modules missing): look at the focus point from the game camera angle
      const d = dbgFocus?.d || 13, p = Math.PI / 4; camLook.set(foc.x, fy + 1.1, foc.z);
      game.camera.position.set(camLook.x, camLook.y + Math.sin(p) * d, camLook.z + Math.cos(p) * d); game.camera.lookAt(camLook);
    }
    // area blend by the focus z
    wgt.r = 1 - smooth(-60, -40, foc.z); wgt.m = smooth(40, 60, foc.z); wgt.f = Math.max(0, 1 - wgt.r - wgt.m);
    mixC('fog', fogC); scene.fog.color.copy(fogC); scene.background.copy(fogC); scene.fog.near = mixN('near'); scene.fog.far = mixN('far');
    mixC('sky', hemi.color); mixC('ground', hemi.groundColor); hemi.intensity = mixN('hemiI');
    mixC('sun', sun.color); sun.intensity = mixN('sunI');
    const ox = mixN2(0), oy = mixN2(1), oz = mixN2(2);
    sun.position.set(foc.x + ox * 1.5, fy + oy * 1.5, foc.z + oz * 1.5); sun.target.position.set(foc.x, fy, foc.z); sun.target.updateMatrixWorld();
    if (bloomPass) bloomPass.strength = mixN('bloom');
    // chunk culling: nearest edge of the chunk to the focus vs fog far + margin
    const lim = scene.fog.far + 8;
    for (const c of chunks) { const dx = Math.max(c.x0 - foc.x, 0, foc.x - c.x1), dz = Math.max(c.z0 - foc.z, 0, foc.z - c.z1); c.group.visible = dx * dx + dz * dz < lim * lim; }
    // camp fx
    const dcamp = Math.hypot(foc.x - CAMP_O.x, foc.z - CAMP_O.z), near = campNear = campNear ? dcamp < 76 : dcamp < 64; // hysteresis: toggling the lights recompiles the shaders
    fireGlow.visible = lampGlow.visible = fireLight.visible = lampLight.visible = near;
    if (near) {
      for (let i = 0; i < flames.length; i++) { const f = flames[i], k = 0.85 + 0.2 * Math.sin(t * 11 + f.userData.ph) + 0.1 * Math.sin(t * 23 + f.userData.ph * 3); f.scale.set(1 + 0.08 * Math.sin(t * 9 + f.userData.ph), k, 1 + 0.08 * Math.cos(t * 8)); f.rotation.y = t * 2; }
      const fl = 0.85 + 0.15 * Math.sin(t * 13) + 0.08 * Math.sin(t * 29); fireLight.intensity = 28 * fl; fireGlow.material.opacity = 0.5 + 0.2 * fl; fireGlow.scale.setScalar(4.5 + fl);
      lampLight.intensity = 9 * (0.9 + 0.1 * Math.sin(t * 7.3)); lampGlow.material.opacity = 0.8 + 0.15 * Math.sin(t * 7.3);
      const pa = sparks.geometry.attributes.position;
      for (let i = 0; i < sparkN; i++) { const s = sp[i]; s.p = (s.p + dt * 0.35) % 1; pa.setXYZ(i, Math.cos(s.a + t) * s.r * (1 + s.p), 0.4 + s.p * 3.2, Math.sin(s.a + t) * s.r * (1 + s.p)); } pa.needsUpdate = true;
    } else { fireLight.intensity = 0; lampLight.intensity = 0; }
    // forest fx
    const wf = wgt.f; halo.visible = shafts.visible = ff.visible = wf > 0.02;
    if (wf > 0.02) {
      shafts.material.opacity = 0.42 * wf; halo.material.opacity = 0.55 * wf; ff.material.opacity = (0.9 + 0.1 * Math.sin(t * 3)) * wf;
      const pa = ff.geometry.attributes.position;
      for (let i = 0; i < FFN; i++) { const f = fb[i], bx = wrap(f.x, foc.x), bz = wrap(f.z, foc.z), x = bx + Math.sin(t * 0.5 * f.b + f.a) * 1.4, z = bz + Math.cos(t * 0.45 * f.b + f.a) * 1.4; pa.setXYZ(i, x, data.heightAt(bx, bz) + f.y + Math.sin(t * 0.8 * f.b + f.a * 2) * 0.5, z); } pa.needsUpdate = true;
    }
    // ruins fx
    const wr = wgt.r; em.visible = fogPatches.visible = lamps.visible = campFx.pools.visible = wr > 0.02;
    if (wr > 0.02) {
      lamps.material.opacity = (0.8 + 0.12 * Math.sin(t * 6.1) + 0.05 * Math.sin(t * 15)) * wr; fogPatches.material.opacity = 0.2 * wr; em.material.opacity = (0.75 + 0.2 * Math.sin(t * 2.4)) * wr; campFx.pools.material.opacity = 0.18 * wr;
      for (let i = 0; i < NF; i++) { const f = fp[i], x = ((f.x + t * f.sp * 4 + 110) % 220) - 110; D.position.set(x, data.heightAt(x, f.z) + 0.9 + Math.sin(t * 0.3 + f.ph) * 0.15, f.z); D.rotation.set(0, 0, 0); D.scale.setScalar(f.s); D.updateMatrix(); fogPatches.setMatrixAt(i, D.matrix); } fogPatches.instanceMatrix.needsUpdate = true;
      const pa = em.geometry.attributes.position;
      for (let i = 0; i < EMN; i++) { const e = eb[i]; e.p = (e.p + dt * e.sp) % 1; const bx = wrap(e.x, foc.x, 60), bz = wrap(e.z, foc.z, 60); pa.setXYZ(i, bx + Math.sin(t * 0.4 + e.a) * 1.2, data.heightAt(bx, bz) + 0.3 + e.p * 9, bz + Math.cos(t * 0.3 + e.a) * 1.2); } pa.needsUpdate = true;
    }
    // waystones
    for (const w of waystones) {
      const lit = unlocked.has(w.id), d = Math.hypot(foc.x - w.x, foc.z - w.z), vis = d < scene.fog.far + 6;
      w.group.visible = vis; if (!vis) continue;
      const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + w.x);
      if (w.flare > 0) w.flare = Math.max(0, w.flare - dt);
      if (lit) { w.rm.opacity = 0.75 + 0.25 * pulse + w.flare; w.rm.color.setRGB(1, 1, 1); w.glow.material.opacity = 0.35 + 0.3 * pulse + w.flare * 0.5; w.glow.scale.setScalar(3.2 + pulse * 0.5 + w.flare * 2); }
      else { w.rm.opacity = 0.3; w.rm.color.setRGB(0.5, 0.35, 0.3); w.glow.material.opacity = 0; }
    }
    if (hp && game.progress?.unlockWaystone) {
      let best = null, bd = 2.5; for (const w of waystones) { const d = Math.hypot(hp.x - w.x, hp.z - w.z); if (d < bd && !unlocked.has(w.id)) { bd = d; best = w; } }
      if (best) { unlocked.add(best.id); game.progress.unlockWaystone(best.id); }
    }
    if (debug && (dbgT += dt) > 2) {
      dbgT = 0; renderer.info.reset(); renderer.render(scene, game.camera);
      const i = renderer.info.render; console.log(`[world] draw calls ${i.calls} (scene+shadow) | triangles ${Math.round(i.triangles / 1000)}k | geometries ${renderer.info.memory.geometries} | focus ${foc.x.toFixed(0)},${foc.z.toFixed(0)}`);
      window.__stats = { calls: i.calls, tris: i.triangles };
    }
  }
  const mixN2 = k => MOOD.meadow.off[k] * wgt.m + MOOD.forest.off[k] * wgt.f + MOOD.ruins.off[k] * wgt.r;
  function wrap(v, c, size = 56) { return c + ((((v - c + size / 2) % size) + size) % size) - size / 2; }

  for (const c of scene.children) if (!before.has(c)) c.userData.world = true; // for draw-call measuring (?debug)
  impl.update = update;
  console.log(`[world] built in ${Math.round(performance.now() - t0)} ms, ${data.colliders.length} colliders, ${chunks.length} chunks`);
}
const impl = { update: null };
export function update(dt, t) { impl.update?.(dt, t); }
