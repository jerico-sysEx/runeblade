// Runeblade PoC environment: Meadow arena. Contract: createEnvironment({ scene, renderer, quality }) -> { update, arenaCenter, spawn, heightAt, sun }
// Assets: ./assets/env (Quaternius Stylized Nature MegaKit Standard, CC0; KayKit Halloween Bits, CC0), recoloured and re-encoded to WebP.
// H3 pass: fight lane across the screen, painted lane blend instead of a stain, two-layer ground (arena patch + world), merged and thinned
// props (leaf-quad thinning by distance), shadows only near the arena, distant canopy cards, tolerant loading (retry once, skip a prop).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const MODEL_URL = new URL('./assets/env/models/', import.meta.url).href;
const ARENA_R = 7.6;      // fully open fight area (>= 7 m)
const WORLD = 64;         // ground size in metres
const CELL = 14;          // static merge / culling cell
const CAST_R = 14;        // only objects this close to the arena centre cast shadows
const PATCH = 32;         // size of the high-resolution arena ground patch (m)

// ---------- seeded random and noise ----------
function makeRng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return hash(xi, yi) * (1 - u) * (1 - v) + hash(xi + 1, yi) * u * (1 - v) + hash(xi, yi + 1) * (1 - u) * v + hash(xi + 1, yi + 1) * u * v;
}
const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.3 + vnoise(x * 4.3, y * 4.3) * 0.15;
// periodic value noise (tiles every P lattice cells) for the macro texture
function pnoise(x, y, P) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const h = (a, b) => hash(((a % P) + P) % P, ((b % P) + P) % P);
  return h(xi, yi) * (1 - u) * (1 - v) + h(xi + 1, yi) * u * (1 - v) + h(xi, yi + 1) * (1 - u) * v + h(xi + 1, yi + 1) * u * v;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

// ---------- terrain shape (arena is flat) ----------
function heightAt(x, z) {
  const r = Math.hypot(x, z);
  const rolling = (fbm(x * 0.05 + 10, z * 0.05) - 0.45) * 4.0 + (fbm(x * 0.17, z * 0.17) - 0.5) * 0.7;
  const bank = smooth(22, 34, r) * 3.2 * (fbm(x * 0.08, z * 0.08 + 5) + 0.3);
  return rolling * smooth(11, 20, r) + bank;
}

const wait = ms => new Promise(r => setTimeout(r, ms));

export async function createEnvironment({ scene, renderer, quality = 'high' } = {}) {
  const low = quality === 'low';
  const Q = low
    ? { ground: 1024, patch: 1024, shadow: 1024, grass: 0.5, strokes: 0.5, dens: 0.55, thin: 0.8 }
    : { ground: 1024, patch: 2048, shadow: 1024, grass: 1, strokes: 1, dens: 1, thin: 1 };
  const ANISO = Math.max(1, Math.min(8, renderer.capabilities?.getMaxAnisotropy?.() || 1));
  const rnd = makeRng(2026), rr = (a, b) => a + (b - a) * rnd();
  const root = new THREE.Group(); root.name = 'environment'; scene.add(root);

  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = !low; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // ---------- main path (far right) ----------
  const pathCurve = new THREE.CatmullRomCurve3([[-30, 22], [-18, 17], [-8, 13.5], [0, 11.5], [7, 9.5], [11.2, 4], [11.6, -3], [9, -9.2], [4.2, -12.6], [0.8, -13.4]]
    .map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.5);
  const pathPts = pathCurve.getSpacedPoints(300);
  const pathDist = (x, z) => { let d = 1e9; for (const p of pathPts) { const q = (p.x - x) ** 2 + (p.z - z) ** 2; if (q < d) d = q; } return Math.sqrt(d); };
  const PF = 256, pField = new Float32Array(PF * PF);
  for (let j = 0; j < PF; j++) for (let i = 0; i < PF; i++) pField[j * PF + i] = pathDist(-WORLD / 2 + (i + 0.5) / PF * WORLD, -WORLD / 2 + (j + 0.5) / PF * WORLD);
  const pathD = (x, z) => {
    const fx = (x + WORLD / 2) / WORLD * PF - 0.5, fz = (z + WORLD / 2) / WORLD * PF - 0.5; const i = Math.min(PF - 2, Math.max(0, Math.floor(fx))), j = Math.min(PF - 2, Math.max(0, Math.floor(fz)));
    const u = Math.min(1, Math.max(0, fx - i)), v = Math.min(1, Math.max(0, fz - j));
    return mix(mix(pField[j * PF + i], pField[j * PF + i + 1], u), mix(pField[(j + 1) * PF + i], pField[(j + 1) * PF + i + 1], u), v);
  };

  // ---------- fight lane (hero on the left, monster on the right, a little depth) ----------
  const SPAWN_H = [-2.2, 0.9], SPAWN_M = [2.2, -0.5];
  const laneCurve = new THREE.CatmullRomCurve3([[-7.5, 2.3], [-4.6, 1.55], SPAWN_H, [0, 0.2], SPAWN_M, [4.8, -1.1], [7.5, -1.9]].map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'catmullrom', 0.5);
  const lanePts = laneCurve.getSpacedPoints(80);
  const laneInfo = (x, z) => { let d = 1e9, bi = 0; for (let i = 0; i < lanePts.length; i++) { const q = (lanePts[i].x - x) ** 2 + (lanePts[i].z - z) ** 2; if (q < d) { d = q; bi = i; } } return [Math.sqrt(d), bi / (lanePts.length - 1)]; };
  const laneD = (x, z) => laneInfo(x, z)[0];
  const laneEnd = t => smooth(0.0, 0.2, t) * smooth(1.0, 0.8, t);
  const LF = 160, LR = 18;                 // lane field: 160 x 160 over +-18 m
  const lField = new Float32Array(LF * LF * 2);
  for (let j = 0; j < LF; j++) for (let i = 0; i < LF; i++) { const [d, t] = laneInfo(-LR + (i + 0.5) / LF * 2 * LR, -LR + (j + 0.5) / LF * 2 * LR); lField[(j * LF + i) * 2] = d; lField[(j * LF + i) * 2 + 1] = t; }
  const laneAt = (x, z) => {
    const fx = (x + LR) / (2 * LR) * LF - 0.5, fz = (z + LR) / (2 * LR) * LF - 0.5, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= LF - 1 || j >= LF - 1) return [99, 0];
    const u = fx - i, v = fz - j, L = (a, b, k) => lField[((j + b) * LF + i + a) * 2 + k];
    return [mix(mix(L(0, 0, 0), L(1, 0, 0), u), mix(L(0, 1, 0), L(1, 1, 0), u), v), L(u > 0.5 ? 1 : 0, v > 0.5 ? 1 : 0, 1)];
  };

  // ---------- models (retry once, then skip that prop only) ----------
  const loader = new GLTFLoader();
  const M = {}; const srcMats = {};
  const names = ['CommonTree_3', 'CommonTree_4', 'CommonTree_5', 'Pine_1', 'Pine_2', 'DeadTree_1', 'DeadTree_3', 'Bush_Common', 'Bush_Common_Flowers', 'Flower_3_Single',
    'Fern_1', 'Plant_1', 'Plant_7', 'Plant_1_Big', 'Clover_1', 'Clover_2', 'Grass_Common_Tall', 'Grass_Wispy_Short', 'Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3',
    'Pebble_Round_1', 'Pebble_Round_3', 'Pebble_Square_2', 'Pebble_Square_5', 'RockPath_Square_Small_2',
    'arch', 'pillar', 'fence_broken', 'fence_pillar_broken'];
  const skipped = [];
  async function loadModel(n) {
    for (let a = 0; a < 2; a++) {
      try {
        const g = await loader.loadAsync(MODEL_URL + n + '.gltf'); g.scene.updateMatrixWorld(true);
        const parts = [];
        g.scene.traverse(o => {
          if (!o.isMesh) return;
          const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
          for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
          geo.computeBoundingBox(); const bb = geo.boundingBox;
          const mname = o.material.name || 'mat'; if (!srcMats[mname]) srcMats[mname] = o.material;
          // leaf meshes made of 4-vertex quads can be thinned later
          const idx = geo.index?.array; let quads = !!idx && geo.attributes.position.count % 4 === 0 && idx.length / 3 === geo.attributes.position.count / 2;
          if (quads) for (let i = 0; i < idx.length; i += 3) if ((idx[i] >> 2) !== (idx[i + 1] >> 2) || (idx[i] >> 2) !== (idx[i + 2] >> 2)) { quads = false; break; }
          parts.push({ geo, mname, minY: bb.min.y, maxY: bb.max.y, quads });
        });
        const box = new THREE.Box3(); parts.forEach(p => box.union(p.geo.boundingBox)); M[n] = { parts, size: box.getSize(new THREE.Vector3()) };
        return;
      } catch (e) {
        if (a === 0) await wait(250 + Math.random() * 250);
        else { skipped.push(n); console.warn(`[env] ${n}.gltf failed twice (${e?.message || e}); that prop is skipped.`); }
      }
    }
  }
  await Promise.all(names.map(loadModel));
  if (!Object.keys(M).length) throw new Error('env: no prop model could be loaded');
  const has = n => !!M[n];
  const availOf = list => list.filter(has);
  const pickOf = list => { const a = availOf(list); return a.length ? a[Math.floor(rnd() * a.length)] : null; };

  const matCache = {};
  const ALPHA = /^(Leaves|Leaf|Flowers)/;
  const getMat = name => matCache[name] ||= (() => {
    const s = srcMats[name]; if (s.map) s.map.anisotropy = ANISO;
    if (name === 'HalloweenBits') return makeRuinMat(s.map);
    return new THREE.MeshLambertMaterial({ map: s.map, vertexColors: true, side: ALPHA.test(name) ? THREE.DoubleSide : THREE.FrontSide, alphaTest: ALPHA.test(name) ? 0.5 : 0, name });
  })();

  // ruin stone: lighter painted warm stone with moss on the low and upward faces (the source atlas is dark slate)
  function makeRuinMat(map) {
    const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, name: 'HalloweenBits' });
    m.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp; varying vec3 vWn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vWn = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWp; varying vec3 vWn;
float rh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(rh(i), rh(i+vec2(1,0)), f.x), mix(rh(i+vec2(0,1)), rh(i+vec2(1,1)), f.x), f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{
  float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
  float n = rn(vWp.xz * 1.9 + vWp.y * 1.3) * 0.6 + rn(vWp.xz * 6.1 + vWp.y * 4.0) * 0.4;
  vec3 stone = mix(vec3(0.46, 0.47, 0.42), vec3(1.0, 0.93, 0.78), smoothstep(0.02, 0.28, l)) * (0.86 + 0.3 * n);
  float low = 1.0 - smoothstep(0.0, 3.2, vWp.y);
  float moss = smoothstep(0.38, 0.7, low * 1.1 + max(vWn.y, 0.0) * 0.5 + (n - 0.5) * 0.9 - 0.3);
  vec3 mc = mix(vec3(0.28, 0.48, 0.15), vec3(0.58, 0.76, 0.28), rn(vWp.xz * 9.0));
  diffuseColor.rgb = mix(stone, mc, moss * 0.9);
}`);
    };
    return m;
  }

  // ---------- static piece collector (merged per cell + material) ----------
  const pieces = [], D = new THREE.Object3D();
  const WHITE = new THREE.Color(1, 1, 1);
  const hsl = (h, s, l, k = 1) => new THREE.Color().setHSL(h, s, l).multiplyScalar(k);
  const arenaR = (x, z) => Math.hypot(x, z);
  function place(mn, it, opts = {}) {
    if (!mn || !has(mn)) return;
    const x = it.x, z = it.z, y = (it.y ?? heightAt(x, z)) + (it.yOff || 0), r = arenaR(x, z);
    D.position.set(x, y, z); D.rotation.set(it.tilt?.[0] || 0, it.ry ?? rnd() * 6.283, it.tilt?.[1] || 0);
    const s = it.s ?? 1; D.scale.set(s, s * (it.sy || 1), s); D.updateMatrix();
    const thin = (opts.thin ?? (r < 13 ? 1 : r < 20 ? 0.7 : 0.5)) * (r < 13 ? 1 : Q.thin);
    pieces.push({ mn, m: D.matrix.clone(), tint: it.tint || WHITE, cast: !!opts.cast && r < CAST_R, x, z, thin, seed: rnd() });
  }
  const gradFor = name => /^(Leaves|Leaf|Flowers|Grass)/.test(name) ? 'leaf' : /^Bark/.test(name) ? 'bark' : 'none';
  // keep a share of the leaf quads and grow the kept ones about their centre so the crown keeps its volume
  function thinQuads(geo, keep, seed) {
    const idx = geo.index.array, pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, nq = pos.count / 4;
    const sel = []; const qa = new Int32Array(nq).fill(-1);
    let kq = 0;
    for (let q = 0; q < nq; q++) if (hash(q + seed * 977, seed * 131) < keep) qa[q] = kq++;
    if (kq === nq) return geo;
    const P = new Float32Array(kq * 12), N = new Float32Array(kq * 12), U = new Float32Array(kq * 8), I = new Uint32Array(kq * 6);
    const g = Math.min(1.5, 1 / Math.sqrt(Math.max(0.05, kq / nq)));
    for (let q = 0; q < nq; q++) {
      const o = qa[q]; if (o < 0) continue;
      let cx = 0, cy = 0, cz = 0; for (let k = 0; k < 4; k++) { cx += pos.getX(q * 4 + k) / 4; cy += pos.getY(q * 4 + k) / 4; cz += pos.getZ(q * 4 + k) / 4; }
      for (let k = 0; k < 4; k++) {
        const s = q * 4 + k, d = o * 4 + k;
        P[d * 3] = cx + (pos.getX(s) - cx) * g; P[d * 3 + 1] = cy + (pos.getY(s) - cy) * g; P[d * 3 + 2] = cz + (pos.getZ(s) - cz) * g;
        N[d * 3] = nor.getX(s); N[d * 3 + 1] = nor.getY(s); N[d * 3 + 2] = nor.getZ(s); U[d * 2] = uv.getX(s); U[d * 2 + 1] = uv.getY(s);
      }
    }
    let n = 0; for (let i = 0; i < idx.length; i += 3) { const q = idx[i] >> 2; if (qa[q] < 0) continue; for (let k = 0; k < 3; k++) I[n++] = qa[q] * 4 + (idx[i + k] & 3); }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(P, 3)); out.setAttribute('normal', new THREE.BufferAttribute(N, 3)); out.setAttribute('uv', new THREE.BufferAttribute(U, 2)); out.setIndex(new THREE.BufferAttribute(I, 1));
    return out;
  }
  // vertex colours: height gradient for leaves and bark, times the piece tint
  function colourPart(geo, part, tint) {
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), kind = gradFor(part.mname), span = Math.max(1e-4, part.maxY - part.minY);
    for (let i = 0; i < pos.count; i++) {
      const t = Math.min(1, Math.max(0, (pos.getY(i) - part.minY) / span)); let r = 1, g = 1, b = 1;
      if (kind === 'leaf') { const u = smooth(0.0, 1.0, t); r = mix(0.5, 1.12, u); g = mix(0.62, 1.08, u); b = mix(0.7, 0.9, u); }
      else if (kind === 'bark') { const u = smooth(0, 0.7, t); r = g = b = mix(0.62, 1.0, u); }
      col[i * 3] = r * tint.r; col[i * 3 + 1] = g * tint.g; col[i * 3 + 2] = b * tint.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const byMn = {};
  function buildStatics() {
    const groups = new Map();
    for (const pc of pieces) {
      const k = Math.floor((pc.x + CELL / 2) / CELL) + ',' + Math.floor((pc.z + CELL / 2) / CELL);
      for (const part of M[pc.mn].parts) {
        const key = k + '|' + part.mname + '|' + (pc.cast ? 1 : 0);
        let arr = groups.get(key); if (!arr) groups.set(key, arr = { mname: part.mname, cast: pc.cast, list: [] });
        let geo = part.geo.clone();
        if (pc.thin < 0.99 && part.quads && gradFor(part.mname) === 'leaf') geo = thinQuads(geo, pc.thin, pc.seed);
        colourPart(geo, part, pc.tint); byMn[pc.mn] = (byMn[pc.mn] || 0) + geo.index.count / 3;
        geo.applyMatrix4(pc.m); arr.list.push(geo);
      }
    }
    let tris = 0, meshes = 0;
    for (const g of groups.values()) {
      const merged = mergeGeometries(g.list, false); g.list.forEach(x => x.dispose());
      const mesh = new THREE.Mesh(merged, getMat(g.mname)); mesh.castShadow = g.cast; mesh.receiveShadow = true; root.add(mesh); tris += merged.index.count / 3; meshes++;
    }
    return { tris, meshes };
  }

  // ---------- layout ----------
  const placed = [];
  const free = (x, z, r) => { for (const p of placed) if ((x - p.x) ** 2 + (z - p.z) ** 2 < (r + p.r) ** 2) return false; return true; };
  const claim = (x, z, r) => placed.push({ x, z, r });
  const aoSpots = [];
  for (const p of pathPts) claim(p.x, p.z, 1.3);
  for (let i = 0; i < lanePts.length; i += 4) claim(lanePts[i].x, lanePts[i].z, 1.9);   // the fight lane stays clear of props
  const laneFree = (x, z, m = 1.6) => laneD(x, z) > m;
  const treeTint = () => { const k = rnd(); const base = k < 0.55 ? [1, 1, 1] : k < 0.8 ? [1.22, 1.1, 0.66] : [0.72, 0.94, 0.92]; const j = rr(0.9, 1.1); return new THREE.Color(base[0] * j, base[1] * j, base[2] * j); };
  const bushTint = () => hsl(rr(0.22, 0.29), rr(0.5, 0.75), rr(0.45, 0.6), 1.5);

  // trees: hand-placed composition (back and flanks), then a forest fill; keep the south (camera side) light
  const treeList = [];
  const addTree = (n, x, z, s) => {
    n = has(n) ? n : pickOf(['CommonTree_3', 'CommonTree_4', 'CommonTree_5']); if (!n) return;
    place(n, { x, z, s, tilt: [rr(-0.03, 0.03), rr(-0.03, 0.03)], tint: n.startsWith('Pine') ? new THREE.Color(0.85, 1, 0.95).multiplyScalar(rr(0.9, 1.1)) : treeTint() }, { cast: true });
    claim(x, z, 1.5 * s); aoSpots.push({ x, z, r: 2.6 * s, a: 0.42 }); treeList.push({ x, z, s });
  };
  [['CommonTree_4', -8.8, -10.5, 1.5], ['CommonTree_3', 9.4, -11, 1.55], ['Pine_1', -13.5, -14, 1.5], ['Pine_2', 13.5, -15, 1.45], ['CommonTree_5', -5.5, -20, 1.9], ['CommonTree_4', 6.5, -21, 1.9],
   ['CommonTree_3', -18.5, -6, 1.5], ['CommonTree_5', 18.5, -5, 1.4], ['CommonTree_4', -14, 3, 1.25], ['CommonTree_3', 14.5, 4.5, 1.3], ['CommonTree_5', -19.5, 10, 1.45], ['Pine_1', 19.5, 12, 1.35],
   ['CommonTree_4', -12, 17, 1.35], ['CommonTree_3', 11, 18, 1.4], ['Pine_2', -25, -16, 1.7], ['CommonTree_5', 25, -17, 1.8], ['CommonTree_3', -26, 4, 1.7], ['CommonTree_4', 26.5, 6, 1.7]]
    .forEach(([n, x, z, s]) => addTree(n, x, z, s));
  const TREES = ['CommonTree_3', 'CommonTree_4', 'CommonTree_5', 'CommonTree_3', 'CommonTree_4', 'Pine_1'];
  const TREE_MAX = Math.round(24 * Q.dens + 4);
  for (let i = 0; i < 3000 && treeList.length < TREE_MAX; i++) {
    const x = rr(-30, 30), z = rr(-28, 28), r = Math.hypot(x, z);
    if (r < 11 || pathD(x, z) < 2.6) continue;
    if (z > 8 && Math.abs(x) < 12) continue;
    if (Math.hypot(x, z + 14) < 5.5) continue; // ruin
    const dens = smooth(11, 24, r) * 0.85 + (z < -8 ? 0.25 : 0); if (rnd() > dens) continue;
    const s = rr(1.0, 1.7) * (r > 24 ? 1.15 : 1); if (!free(x, z, 1.5 * s)) continue;
    addTree(TREES[Math.floor(rnd() * TREES.length)], x, z, s);
  }

  // ruin landmark behind the arena, the path leads to it
  const RU = { x: 0.6, z: -15 };
  place('arch', { x: RU.x, z: RU.z, s: 1.95, ry: 0.03 }, { cast: true });
  [['pillar', -5.0, 1.2, 1.5, 0.4], ['pillar', 5.4, 0.6, 1.3, 1.2], ['pillar', -3.0, 3.4, 0.8, 0.0], ['fence_pillar_broken', -4.4, 3.4, 1.7, 0.2], ['fence_broken', -2.4, 3.0, 1.5, 0.1],
   ['fence_broken', 3.4, 3.3, 1.5, -0.2], ['fence_pillar_broken', 5.0, 3.6, 1.6, 0.3], ['pillar', 2.2, 4.2, 0.7, 0.9]]
    .forEach(([n, dx, dz, s, ry]) => place(n, { x: RU.x + dx, z: RU.z + dz, s, ry }, { cast: true }));
  claim(RU.x, RU.z, 5.5); aoSpots.push({ x: RU.x, z: RU.z, r: 5.5, a: 0.35 });

  // rocks and clusters on the arena ring (low to read, 1-2 m); two of them frame the lane ends
  const rockTint = () => new THREE.Color(rr(1.0, 1.1), rr(0.98, 1.06), rr(0.9, 1.0));
  const ROCKS = ['Rock_Medium_1', 'Rock_Medium_2', 'Rock_Medium_3'], PEBBLES = ['Pebble_Round_1', 'Pebble_Round_3', 'Pebble_Square_2', 'Pebble_Square_5'];
  const rockCluster = (cx, cz, n, sc) => {
    for (let i = 0; i < n; i++) {
      const x = cx + rr(-1.2, 1.2), z = cz + rr(-1.2, 1.2), s = rr(0.3, 0.6) * sc * (i === 0 ? 1.5 : 1);
      place(pickOf(ROCKS), { x, z, s, yOff: -0.1 * s, tint: rockTint(), tilt: [rr(-0.1, 0.1), rr(-0.1, 0.1)] }, { cast: s > 0.5 });
      aoSpots.push({ x, z, r: 1.1 * s, a: 0.4 });
    }
    for (let i = 0; i < n * 2; i++) place(pickOf(PEBBLES), { x: cx + rr(-2.4, 2.4), z: cz + rr(-2.4, 2.4), s: rr(0.5, 1.0), tint: rockTint() });
    claim(cx, cz, 1.6 * sc);
  };
  [[-9.5, 3.8, 3, 1.1], [9.6, 4.6, 3, 1.15], [-9.2, -5.0, 4, 1.3], [8.4, -7.2, 3, 1.1], [-4.5, -9.8, 2, 1.0], [5.5, 9.4, 2, 0.95], [-6.6, 8.6, 2, 0.9], [-7.0, -1.6, 3, 1.2], [8.6, -2.6, 3, 1.15]]
    .forEach(([x, z, n, s]) => { if (pathD(x, z) > 2.4 && laneFree(x, z, 2.2)) rockCluster(x, z, n, s); });
  // fallen logs (dead trunks lying down, half sunk)
  const logs = [[-7.6, -4.2, 1.1, 0.4], [8.2, 1.9, 0.9, 2.4], [6.4, -9.0, 1.0, -0.6]];
  for (const [x, z, s, ry] of logs) if (pathD(x, z) > 2.2 && laneFree(x, z, 2.4)) { place(pickOf(['DeadTree_1', 'DeadTree_3']), { x, z, s: s * 0.62, ry, tilt: [0, Math.PI / 2], yOff: 0.32 * s }, { cast: true }); claim(x, z, 2.2 * s); aoSpots.push({ x, z, r: 2.0 * s, a: 0.35 }); }

  // path stones (pebbles, a few flat stones)
  for (let i = 4; i < pathPts.length - 4; i += 6) {
    const p = pathPts[i], q = pathPts[i + 1], tl = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = -(q.z - p.z) / tl, nz = (q.x - p.x) / tl;
    if (Math.hypot(p.x, p.z) < ARENA_R - 1.5 || Math.abs(p.x) > 26) continue;
    for (const side of [-1, 1]) if (rnd() < 0.35) place(rnd() < 0.3 ? 'RockPath_Square_Small_2' : pickOf(PEBBLES), { x: p.x + nx * side * rr(1.2, 1.6), z: p.z + nz * side * rr(1.2, 1.6), s: rr(0.5, 0.9), yOff: -0.02, tint: rockTint() });
  }

  // bushes: low wall around the arena (gaps), more at tree bases
  const bushSpot = (x, z, s) => { place(rnd() < 0.15 && has('Bush_Common_Flowers') ? 'Bush_Common_Flowers' : 'Bush_Common', { x, z, s, tint: bushTint() }, { thin: Q.thin * (Math.hypot(x, z) < 13 ? 0.6 : 0.45) }); claim(x, z, 0.7 * s); aoSpots.push({ x, z, r: 1.1 * s, a: 0.3 }); };
  for (let i = 0, n = Math.round(60 * Q.dens); i < 80 && n > 0; i++) {
    const a = rr(0, 6.283), d = rr(ARENA_R + 0.7, ARENA_R + 4.8), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (pathD(x, z) < 2.0 || !free(x, z, 0.5) || (z > 6 && Math.abs(x) < 5)) continue;
    bushSpot(x, z, rr(0.55, 1.0) * (d > ARENA_R + 2.5 ? 1.25 : 1)); n--;
  }
  for (let i = 0, n = Math.round(24 * Q.dens); i < 60 && n > 0; i++) { const t = treeList[Math.floor(rnd() * treeList.length)]; if (!t) break; const a = rnd() * 6.283, d = rr(1.8, 4.2) * t.s, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; if (Math.hypot(x, z) < ARENA_R + 1 || pathD(x, z) < 2.0 || !free(x, z, 0.5)) continue; bushSpot(x, z, rr(0.8, 1.3)); n--; }

  // ground cover: ferns, plants, clover, kit flowers, tufts (never in the middle of the arena)
  const cover = ['Fern_1', 'Plant_1', 'Plant_7', 'Plant_1', 'Plant_7', 'Plant_1_Big', 'Clover_1', 'Fern_1'];
  for (let i = 0, N = Math.round(170 * Q.dens); i < N; i++) {
    const a = rr(0, 6.283), d = Math.sqrt(rr(ARENA_R * ARENA_R * 0.9, 21 * 21)), x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (pathD(x, z) < 1.2 || !laneFree(x, z)) continue;
    place(pickOf(cover), { x, z, s: rr(0.4, 0.8), tint: bushTint() });
  }
  for (const t of treeList) for (let i = 0; i < 2; i++) { const a = rnd() * 6.283, d = rr(1.0, 3.0) * t.s, x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d; if (Math.hypot(x, z) < ARENA_R || Math.hypot(x, z) > 22 || pathD(x, z) < 1.6) continue; place(pickOf(['Fern_1', 'Plant_1_Big', 'Fern_1']), { x, z, s: rr(0.6, 1.1), tint: bushTint() }); }
  for (let i = 0, N = Math.round(10 * Q.dens); i < N; i++) { // kit flower singles in patches
    const a = rr(0, 6.283), d = rr(ARENA_R + 0.2, 20), cx = Math.cos(a) * d, cz = Math.sin(a) * d, k = Math.floor(rr(2, 4));
    for (let j = 0; j < k; j++) { const x = cx + rr(-1.4, 1.4), z = cz + rr(-1.4, 1.4); if (Math.hypot(x, z) < ARENA_R + 0.2 || pathD(x, z) < 1.0 || !laneFree(x, z)) continue; place('Flower_3_Single', { x, z, s: rr(0.32, 0.55), tint: new THREE.Color(rr(0.95, 1.25), rr(0.95, 1.2), rr(0.95, 1.3)) }); }
  }
  for (let i = 0, N = Math.round(40 * Q.dens); i < N; i++) { // tall kit tufts
    const a = rr(0, 6.283), d = rr(ARENA_R + 0.2, 21), x = Math.cos(a) * d, z = Math.sin(a) * d; if (pathD(x, z) < 1.2 || !laneFree(x, z)) continue;
    place(pickOf(['Grass_Common_Tall', 'Grass_Wispy_Short']), { x, z, s: rr(0.4, 0.75), tint: new THREE.Color(rr(1.0, 1.35), rr(0.95, 1.2), rr(0.6, 0.85)) });
  }

  // ---------- painted ground: world layer + a high-resolution arena patch, lane blend, no stain ----------
  function paintGround(S, cx, cz, size) {
    const B = S / 2, ox = cx - size / 2, oz = cz - size / 2, k = S / size;
    const base = document.createElement('canvas'); base.width = base.height = B; const bg = base.getContext('2d'), id = bg.createImageData(B, B), d = id.data, mask = new Float32Array(B * B), lmask = new Float32Array(B * B);
    const deep = [58, 118, 48], mid = [106, 172, 62], light = [158, 206, 86], yel = [198, 198, 96], inner1 = [100, 168, 58], inner2 = [166, 208, 86], dirtA = [176, 143, 94], dirtB = [140, 109, 69], pathC = [190, 156, 104];
    const dry = [186, 192, 94], laneA = [214, 188, 126], laneB = [184, 156, 102];
    const lerp3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
    for (let j = 0; j < B; j++) for (let i = 0; i < B; i++) {
      const x = ox + (i + 0.5) / B * size, z = oz + (j + 0.5) / B * size, r = Math.hypot(x, z);
      const n1 = fbm(x * 0.09, z * 0.09), n2 = fbm(x * 0.35 + 20, z * 0.35), n3 = vnoise(x * 2.0, z * 2.0);
      let c = lerp3(deep, mid, smooth(0.3, 0.6, n1)); c = lerp3(c, light, smooth(0.55, 0.85, n2) * 0.6); c = lerp3(c, yel, smooth(0.6, 0.8, fbm(x * 0.06 + 90, z * 0.06)) * 0.5);
      const mott = 0.86 + 0.28 * fbm(x * 0.75 + 11, z * 0.75); const far = smooth(13, 30, r); c = [c[0] * mix(1, 0.74, far) * mott, c[1] * mix(1, 0.8, far) * mott, c[2] * mix(1, 0.74, far) * mott];
      const ar = 1 - smooth(ARENA_R - 1.5, ARENA_R + 3.5, r);
      c = lerp3(c, lerp3(inner1, inner2, smooth(0.4, 0.6, fbm(x * 0.2 + 5, z * 0.2 + 9))), ar * 0.9);
      c = lerp3(c, lerp3(c, [88, 150, 58], 0.6), smooth(0.55, 0.7, fbm(x * 0.4 + 3, z * 0.4 + 44)) * ar * 0.5);
      // fight lane: grass -> trampled dry grass -> pale earth, ragged edge from noise
      const [ld, lt] = laneAt(x, z), lw = (1 - smooth(0.2, 1.6, ld + (n2 - 0.5) * 0.8)) * laneEnd(lt);
      const lcore = smooth(0.5, 0.9, lw + (vnoise(x * 3.1 + 7, z * 3.1) - 0.5) * 0.45);
      c = lerp3(c, dry, lw * 0.5);
      c = lerp3(c, lerp3(laneA, laneB, smooth(0.3, 0.7, n3)), lcore * 0.8);
      // main path (far right)
      const pd = pathD(x, z) + (n2 - 0.5) * 0.7, pm = 1 - smooth(0.95, 1.8, pd);
      c = lerp3(c, lerp3(pathC, dirtB, smooth(0.4, 0.8, n3) * 0.5), pm);
      const edgeDark = smooth(0.9, 1.8, pd) * (1 - smooth(1.8, 2.5, pd)); const kk = 1 - edgeDark * 0.12;
      const o = (j * B + i) * 4; d[o] = c[0] * kk; d[o + 1] = c[1] * kk; d[o + 2] = c[2] * kk; d[o + 3] = 255; mask[j * B + i] = Math.max(pm, lcore * 0.8); lmask[j * B + i] = lw;
    }
    bg.putImageData(id, 0, 0);
    const cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d'); g.imageSmoothingEnabled = true; g.drawImage(base, 0, 0, S, S);
    const mk = (px, py) => mask[Math.min(B - 1, Math.max(0, (py / 2) | 0)) * B + Math.min(B - 1, Math.max(0, (px / 2) | 0))];
    const lk = (px, py) => lmask[Math.min(B - 1, Math.max(0, (py / 2) | 0)) * B + Math.min(B - 1, Math.max(0, (px / 2) | 0))];
    const gr = makeRng(99), r2 = (a, b) => a + (b - a) * gr(); g.lineCap = 'round';
    const px2 = wx => (wx - ox) * k, py2 = wz => (wz - oz) * k, inside = (px, py) => px >= 0 && py >= 0 && px < S && py < S, sc = S / 2048;
    const greens = ['#5f9e3a', '#7fba47', '#a6d25a', '#4a8a34', '#c4dc6a', '#6aa840'], drys = ['#b7bf62', '#9db04c', '#cdc874', '#86a844'];
    // brush strokes: short grass marks (dry tones near the lane)
    for (let i = 0, N = 30000 * Q.strokes * sc * sc; i < N; i++) {
      const px = gr() * S, py = gr() * S; if (mk(px, py) > 0.4) continue; const len = r2(4, 10) * sc, lw = lk(px, py);
      g.strokeStyle = lw > 0.25 && gr() < lw + 0.2 ? drys[(gr() * drys.length) | 0] : greens[(gr() * greens.length) | 0]; g.globalAlpha = r2(0.25, 0.6); g.lineWidth = r2(1.0, 2.0) * sc;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + r2(-3, 3) * sc, py - len); g.stroke();
    }
    // tufts near the arena edge and beyond (fanned strokes)
    for (let i = 0, N = 16000 * Q.strokes * sc * sc; i < N; i++) {
      const a = gr() * 6.283, dd = r2(2.0, 16), px = px2(Math.cos(a) * dd), py = py2(Math.sin(a) * dd); if (!inside(px, py) || mk(px, py) > 0.4) continue;
      const s = r2(0.7, 1.3) * sc, col = greens[(gr() * greens.length) | 0]; g.strokeStyle = col; g.globalAlpha = 0.8; g.lineWidth = 1.6 * s;
      for (let q = -1; q <= 1; q++) { g.beginPath(); g.moveTo(px, py); g.lineTo(px + q * 5 * s, py - r2(9, 16) * s); g.stroke(); }
    }
    // worn earth: speckle on the lane core and the path
    for (let i = 0, N = 40000 * Q.strokes * sc * sc; i < N; i++) {
      const px = gr() * S, py = gr() * S, mm = mk(px, py); if (mm < 0.35) continue; const l = gr() < 0.5;
      g.globalAlpha = r2(0.2, 0.5); g.fillStyle = l ? '#d9bd86' : '#6b4f30'; const s = r2(0.8, 2.2) * sc; g.fillRect(px, py, s, s);
    }
    // grass blades growing back into the lane edge
    for (let i = 0, N = 14000 * Q.strokes * sc * sc; i < N; i++) {
      const px = gr() * S, py = gr() * S, lw = lk(px, py); if (lw < 0.15 || lw > 0.8 || gr() > 0.6) continue;
      g.strokeStyle = greens[(gr() * greens.length) | 0]; g.globalAlpha = 0.75; g.lineWidth = r2(1.0, 1.7) * sc; const len = r2(5, 11) * sc;
      g.beginPath(); g.moveTo(px, py); g.lineTo(px + r2(-3, 3) * sc, py - len); g.stroke();
    }
    // petals / tiny flowers in clusters (mostly the outer ring)
    const pc = ['#ffffff', '#ffe27a', '#ff8fb8', '#b9a0ff', '#8db4ff', '#ffb36b'];
    for (let c = 0; c < 170 * Q.strokes; c++) {
      const a = gr() * 6.283, dd = r2(ARENA_R - 1.2, 19), cx0 = Math.cos(a) * dd, cz0 = Math.sin(a) * dd, col = pc[(gr() * pc.length) | 0], n = 8 + ((gr() * 18) | 0);
      for (let q = 0; q < n; q++) { const px = px2(cx0 + r2(-1.1, 1.1)), py = py2(cz0 + r2(-1.1, 1.1)); if (!inside(px, py) || mk(px, py) > 0.4) continue; g.globalAlpha = 0.95; g.fillStyle = col; g.beginPath(); g.arc(px, py, r2(1.6, 3.0) * sc, 0, 6.3); g.fill(); g.globalAlpha = 0.9; g.fillStyle = '#f6c640'; g.fillRect(px - 0.5, py - 0.5, 1.2, 1.2); }
    }
    // flat painted stones (not on the lane)
    const stones = [];
    for (let q = 0; q < 26; q++) { const a = gr() * 6.283, dd = r2(4.5, 10.5); stones.push([Math.cos(a) * dd, Math.sin(a) * dd]); }
    for (let q = 0; q < pathPts.length; q += 14) { const p = pathPts[q]; stones.push([p.x + r2(-1.3, 1.3), p.z + r2(-1.3, 1.3)]); }
    for (const [sx, sz] of stones) {
      const px = px2(sx), py = py2(sz), w = r2(5, 11) * sc, h = w * r2(0.55, 0.8), rot = r2(0, 3), tone = r2(0.85, 1.12); if (!inside(px, py) || laneD(sx, sz) < 1.4) continue;
      g.globalAlpha = 0.4; g.fillStyle = '#2d2a1a'; g.beginPath(); g.ellipse(px + 2.5 * sc, py + 3 * sc, w * 1.05, h * 1.05, rot, 0, 6.3); g.fill();
      g.globalAlpha = 1; g.fillStyle = `rgb(${176 * tone | 0},${160 * tone | 0},${128 * tone | 0})`; g.beginPath(); g.ellipse(px, py, w, h, rot, 0, 6.3); g.fill();
      g.fillStyle = `rgba(255,248,225,0.4)`; g.beginPath(); g.ellipse(px - w * 0.2, py - h * 0.25, w * 0.6, h * 0.5, rot, 0, 6.3); g.fill();
      g.strokeStyle = 'rgba(60,52,38,0.55)'; g.lineWidth = 1.2 * sc; g.beginPath(); g.ellipse(px, py, w, h, rot, 0.4, 2.6); g.stroke();
    }
    // baked soft AO under trees, bushes, rocks and logs
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = 1;
    for (const s of aoSpots) {
      const px = px2(s.x), py = py2(s.z), rad = s.r * 1.5 * k, v = 255 * (1 - s.a); if (px < -rad || py < -rad || px > S + rad || py > S + rad) continue;
      const grd = g.createRadialGradient(px, py, 0, px, py, rad);
      grd.addColorStop(0, `rgb(${v | 0},${(v * 1.02) | 0},${(v * 0.96) | 0})`); grd.addColorStop(1, 'rgb(255,255,255)'); g.fillStyle = grd; g.fillRect(px - rad, py - rad, rad * 2, rad * 2);
    }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = ANISO; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; return tex;
  }
  const GN = low ? 48 : 64;
  const gGeo = new THREE.PlaneGeometry(WORLD, WORLD, GN, GN); gGeo.rotateX(-Math.PI / 2);
  { const p = gGeo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i))); gGeo.computeVertexNormals(); }
  // tiling layers: painted grass-blade grain, plus a periodic macro blotch map (different scales so the repeat does not show)
  const detail = (() => {
    const T = 512, c = document.createElement('canvas'); c.width = c.height = T; const g = c.getContext('2d'), gr = makeRng(5);
    g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, T, T); g.lineCap = 'round';
    for (let i = 0; i < 7000; i++) {
      const x = gr() * T, y = gr() * T, len = 6 + gr() * 14, lum = gr() < 0.5 ? 150 + gr() * 50 : 235 + gr() * 20; g.strokeStyle = `rgb(${lum},${lum},${lum * 0.95})`; g.globalAlpha = 0.5; g.lineWidth = 1.4 + gr() * 1.2;
      for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + (gr() - 0.5) * 6, y + oy - len); g.stroke(); }
    }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const macro = (() => {
    const T = 128, c = document.createElement('canvas'); c.width = c.height = T; const g = c.getContext('2d'), id = g.createImageData(T, T), d = id.data;
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const u = i / T * 4, v = j / T * 4, a = pnoise(u, v, 4) * 0.6 + pnoise(u * 2, v * 2, 8) * 0.3 + pnoise(u * 4, v * 4, 16) * 0.1, b = pnoise(u + 3.3, v + 1.7, 4);
      const o = (j * T + i) * 4; d[o] = 255 * (0.78 + 0.34 * a + 0.1 * (b - 0.5)); d[o + 1] = 255 * (0.82 + 0.3 * a); d[o + 2] = 255 * (0.74 + 0.3 * a - 0.14 * (b - 0.5)); d[o + 3] = 255;
    }
    g.putImageData(id, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const gmat0 = new THREE.MeshLambertMaterial({ map: paintGround(Q.ground, 0, 0, WORLD) });
  const patchTex = paintGround(Q.patch, 0, 0, PATCH);
  gmat0.onBeforeCompile = sh => {
    sh.uniforms.uDetail = { value: detail }; sh.uniforms.uMacro = { value: macro }; sh.uniforms.uPatch = { value: patchTex }; sh.uniforms.uPatchSize = { value: PATCH };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWxz;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWxz = position.xz;');
    sh.fragmentShader = 'uniform sampler2D uDetail; uniform sampler2D uMacro; uniform sampler2D uPatch; uniform float uPatchSize; varying vec2 vWxz;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
      vec4 gb = texture2D(map, vMapUv);
      vec2 pu = vec2(vWxz.x, -vWxz.y) / uPatchSize + 0.5; float pw = 1.0 - smoothstep(0.34, 0.5, max(abs(pu.x - 0.5), abs(pu.y - 0.5)));
      gb = mix(gb, texture2D(uPatch, pu), pw);
      vec3 d1 = texture2D(uDetail, vWxz * 0.31).rgb, d2 = texture2D(uDetail, vec2(vWxz.x * 0.173 + vWxz.y * 0.121, vWxz.y * 0.197 - vWxz.x * 0.089)).rgb;
      vec3 mc = texture2D(uMacro, vWxz * 0.037).rgb * texture2D(uMacro, vec2(vWxz.y * 0.0113 + 0.31, -vWxz.x * 0.0131)).rgb * 1.25;
      diffuseColor *= vec4(gb.rgb * d1 * d2 * 2.0 * mc, 1.0);`);
  };
  const ground = new THREE.Mesh(gGeo, gmat0); ground.receiveShadow = true; root.add(ground);

  const staticInfo = buildStatics();

  // ---------- wind grass (instanced blades, per cell for culling) + lane-edge tufts ----------
  const windU = { value: 0 };
  const bg = new THREE.BufferGeometry(), w = 0.055;
  bg.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, -w * 0.75, 0.45, 0.02, w * 0.75, 0.45, 0.02, 0, 1, 0.06], 3));
  bg.setAttribute('color', new THREE.Float32BufferAttribute([0.3, 0.52, 0.2, 0.3, 0.52, 0.2, 0.52, 0.76, 0.26, 0.52, 0.76, 0.26, 0.8, 0.92, 0.42], 3));
  bg.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(15).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); bg.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const gmat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  gmat.onBeforeCompile = sh => {
    sh.uniforms.uTime = windU;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 ip = vec2(instanceMatrix[3].x, instanceMatrix[3].z); float ph = ip.x * 0.35 + ip.y * 0.22;
        float wv = sin(uTime * 1.6 + ph) * 0.6 + sin(uTime * 2.7 + ph * 1.9) * 0.25;
        transformed.x += wv * position.y * position.y * 0.3; transformed.z += cos(uTime * 1.3 + ph) * position.y * position.y * 0.13;
      #endif`);
  };
  const CG = 22;
  const cellsG = new Map(), pushG = (list, x, z, r) => { const k = Math.floor((x + CG / 2) / CG) + ',' + Math.floor((z + CG / 2) / CG); (list.get(k) || list.set(k, []).get(k)).push([x, z, r]); };
  { const N = Math.floor(3200 * Q.grass); for (let i = 0; i < N; i++) {
    const a = rr(0, 6.283), r = Math.sqrt(rr(ARENA_R * ARENA_R * 0.55, 24 * 24)); const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const inside = r < ARENA_R + 0.2; if (inside && rnd() > 0.1) { continue; }
    if (pathD(x, z) < 1.0 || laneD(x, z) < 1.3 || (!inside && rnd() > smooth(ARENA_R, ARENA_R + 3.6, r) + 0.06)) continue;
    pushG(cellsG, x, z, r);
  } }
  let grassTris = 0, grassMeshes = 0;
  const makeBlades = (list, per, hfn, spread) => {
    const im = new THREE.InstancedMesh(bg, gmat, list.length * per); let n = 0;
    for (const [x, z, r] of list) {
      const hmul = hfn(r); const tint = hsl(rr(0.2, 0.3), rr(0.45, 0.7), rr(0.38, 0.5), 1.45);
      for (let j = 0; j < per; j++) {
        const px = x + rr(-spread, spread), pz = z + rr(-spread, spread); D.position.set(px, heightAt(px, pz) - 0.02, pz); D.rotation.set(rr(-0.15, 0.15), rnd() * 6.283, rr(-0.15, 0.15)); D.scale.set(rr(0.8, 1.3), rr(0.4, 0.85) * hmul * 1.1, 1); D.updateMatrix();
        im.setMatrixAt(n, D.matrix); im.setColorAt(n, tint); n++;
      }
    }
    im.computeBoundingSphere(); im.receiveShadow = true; root.add(im); grassTris += n * 3; grassMeshes++;
  };
  for (const list of cellsG.values()) makeBlades(list, 4, r => (r < ARENA_R + 1 ? 0.35 : mix(0.5, 1.0, smooth(ARENA_R, ARENA_R + 7, r))), 0.2);
  { // small tufts along both lane edges
    const edge = [];
    for (let i = 2; i < lanePts.length - 2; i += 1) {
      const p = lanePts[i], q = lanePts[i + 1], tl = Math.hypot(q.x - p.x, q.z - p.z) || 1, nx = -(q.z - p.z) / tl, nz = (q.x - p.x) / tl, e = laneEnd(i / (lanePts.length - 1));
      for (const side of [-1, 1]) if (rnd() < 0.45 * e + 0.1) { const o = rr(1.05, 1.75) * side; edge.push([p.x + nx * o, p.z + nz * o, 9]); }
    }
    makeBlades(edge, 6, () => 0.38, 0.16);
  }

  // ---------- flower cards: one merged mesh, 8 species in an atlas, grouped in drifts with a soft falloff ----------
  const SPEC = [['#ffffff', '#f2c230', 8, 1.0], ['#6f8cff', '#fff3a0', 5, 1.0], ['#ff86b4', '#ffe27a', 6, 1.0], ['#b98cff', '#ffd75e', 5, 1.0], ['#ff6b4a', '#7a2a1a', 4, 1.25], ['#ffd23a', '#c4801a', 5, 0.9], ['#8ad6ff', '#ffffff', 6, 0.85], ['#f4a0ff', '#ffe9a0', 7, 1.15]];
  const atlas = (() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
    SPEC.forEach(([petal, center, np, tall], s) => {
      const ox = (s % 4) * 128, oy = Math.floor(s / 4) * 128;
      g.save(); g.translate(ox, oy);
      g.strokeStyle = '#3f8a3a'; g.lineWidth = 5; g.beginPath(); g.moveTo(64, 128); g.quadraticCurveTo(60 + (s % 3) * 4, 90, 64, 56); g.stroke();
      g.fillStyle = '#4a9a3f'; g.beginPath(); g.ellipse(52, 104, 14, 5, -0.6, 0, 7); g.fill(); g.beginPath(); g.ellipse(76, 92, 13, 5, 0.6, 0, 7); g.fill();
      const R = 15 * tall;
      if (s === 4) { // cup-shaped bloom
        g.fillStyle = petal; g.beginPath(); g.moveTo(44, 30); g.quadraticCurveTo(46, 62, 64, 64); g.quadraticCurveTo(82, 62, 84, 30); g.lineTo(74, 38); g.lineTo(64, 22); g.lineTo(54, 38); g.closePath(); g.fill();
      } else if (s === 6) { // drooping bells
        for (let b = 0; b < 3; b++) { const bx = 50 + b * 14, by = 40 + b * 9; g.fillStyle = petal; g.beginPath(); g.ellipse(bx, by, 9, 12, 0.2 - b * 0.2, 0, 7); g.fill(); }
      } else {
        for (let i = 0; i < np; i++) { const a = (i / np) * 6.283; g.fillStyle = petal; g.beginPath(); g.ellipse(64 + Math.cos(a) * R * 1.1, 42 + Math.sin(a) * R * 1.1, R, R * 0.6, a, 0, 7); g.fill(); }
        g.fillStyle = center; g.beginPath(); g.arc(64, 42, 9, 0, 7); g.fill();
      }
      g.restore();
    });
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO; return t;
  })();
  let flowerTris = 0;
  {
    const pos = [], uv = [], nor = [], col = [], idx = []; let vb = 0;
    const addFlower = (x, z, s, sp, tint) => {
      const h = 0.5 * s * (SPEC[sp][3]), ww = 0.28 * s, ry = rnd() * Math.PI, y0 = heightAt(x, z) - 0.02, u0 = (sp % 4) / 4, v0 = 1 - (Math.floor(sp / 4) + 1) / 2;
      for (let q = 0; q < 2; q++) {
        const a = ry + q * Math.PI / 2, cx = Math.cos(a) * ww, cz = Math.sin(a) * ww;
        pos.push(x - cx, y0, z - cz, x + cx, y0, z + cz, x + cx, y0 + h, z + cz, x - cx, y0 + h, z - cz);
        uv.push(u0, v0, u0 + 0.25, v0, u0 + 0.25, v0 + 0.5, u0, v0 + 0.5);
        for (let i = 0; i < 4; i++) { nor.push(0, 1, 0); col.push(tint.r, tint.g, tint.b); }
        idx.push(vb, vb + 1, vb + 2, vb, vb + 2, vb + 3); vb += 4; flowerTris += 2;
      }
    };
    const drifts = Math.round(34 * Q.dens);
    for (let p = 0; p < drifts; p++) {
      const a = rr(0, 6.283), d = rr(ARENA_R + 0.6, 21), cx = Math.cos(a) * d, cz = Math.sin(a) * d; if (!laneFree(cx, cz, 1.2)) continue;
      const rad = rr(1.1, 2.6), k = Math.floor(rr(10, 26) * Q.dens), main = Math.floor(rnd() * 8), second = Math.floor(rnd() * 8), third = Math.floor(rnd() * 8), hs = rr(0.8, 1.2);
      for (let i = 0; i < k; i++) {
        const aa = rnd() * 6.283, dd = rad * Math.pow(rnd(), 0.8) * (0.4 + 0.6 * rnd()), x = cx + Math.cos(aa) * dd, z = cz + Math.sin(aa) * dd, r = Math.hypot(x, z);
        if (r < ARENA_R || pathD(x, z) < 0.9 || !laneFree(x, z, 1.3) || rnd() > smooth(ARENA_R, ARENA_R + 3.5, r) + 0.1) continue;
        const u = rnd(), sp = u < 0.55 ? main : u < 0.82 ? second : u < 0.94 ? third : Math.floor(rnd() * 8), j = rr(0.9, 1.15);
        addFlower(x, z, rr(0.55, 1.3) * hs, sp, new THREE.Color(j * rr(0.92, 1.08), j * rr(0.92, 1.06), j * rr(0.9, 1.1)));
      }
    }
    for (let i = 0, N = Math.round(120 * Q.dens); i < N; i++) { // lone flowers between the drifts
      const a = rr(0, 6.283), d = rr(ARENA_R + 0.4, 22), x = Math.cos(a) * d, z = Math.sin(a) * d; if (pathD(x, z) < 0.9 || !laneFree(x, z, 1.3)) continue;
      addFlower(x, z, rr(0.5, 1.1), Math.floor(rnd() * 8), WHITE);
    }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); fg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); fg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); fg.setIndex(idx);
    const fm = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true }));
    fm.frustumCulled = false; fm.receiveShadow = true; root.add(fm);
  }

  // ---------- distant tree cards: real trees baked to impostors (render target), ringed past the forest, fill the sky holes ----------
  let cardTris = 0;
  try {
    const TN = availOf(['CommonTree_3', 'CommonTree_4', 'CommonTree_5', 'Pine_1']), CELLPX = low ? 256 : 512;
    if (TN.length) {
      const rt = new THREE.WebGLRenderTarget(CELLPX * TN.length, CELLPX, { depthBuffer: true }); rt.texture.colorSpace = THREE.SRGBColorSpace; rt.texture.anisotropy = ANISO; rt.scissorTest = true;
      const bs = new THREE.Scene(); bs.add(new THREE.HemisphereLight('#c4dcff', '#98a45a', 1.25)); const bl = new THREE.DirectionalLight('#fff1d6', 2.7); bl.position.set(-0.5, 0.9, 0.7); bs.add(bl);
      const prev = { rt: renderer.getRenderTarget(), auto: renderer.autoClear, tm: renderer.toneMapping, shadow: renderer.shadowMap.autoUpdate }; const cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
      renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear();
      const info = [];
      TN.forEach((n, i) => {
        const g = new THREE.Group(), box = new THREE.Box3();
        for (const part of M[n].parts) { const geo = part.geo.clone(); colourPart(geo, part, WHITE); const m = new THREE.Mesh(geo, getMat(part.mname)); g.add(m); box.union(part.geo.boundingBox); }
        const sz = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3()), S = Math.max(sz.x, sz.z, sz.y) * 1.04;
        const cam = new THREE.OrthographicCamera(-S / 2, S / 2, S / 2, -S / 2, 0.1, 100); cam.position.set(ctr.x, box.min.y + S / 2, ctr.z + 30); cam.lookAt(ctr.x, box.min.y + S / 2, ctr.z);
        bs.add(g); rt.viewport.set(i * CELLPX, 0, CELLPX, CELLPX); rt.scissor.set(i * CELLPX, 0, CELLPX, CELLPX); renderer.render(bs, cam); bs.remove(g);
        g.traverse(o => o.geometry?.dispose()); info.push({ S, trunk: Math.max(0, -box.min.y) });
      });
      renderer.setRenderTarget(prev.rt); renderer.autoClear = prev.auto; renderer.shadowMap.autoUpdate = prev.shadow; renderer.setClearColor(cc, ca); renderer.toneMapping = prev.tm;
      const pos = [], uv = [], col = [], idx = []; let vb = 0; const nCards = low ? 40 : 60;
      for (let i = 0; i < nCards; i++) {
        const a = (i + rnd() * 0.8) / nCards * 6.283, rad = rr(27, 31.5); let x = Math.cos(a) * rad, z = Math.sin(a) * rad; x = Math.max(-31, Math.min(31, x)); z = Math.max(-31, Math.min(31, z));
        const v = Math.floor(rnd() * TN.length), sc = rr(1.2, 1.8) * (TN[v].startsWith('Pine') ? 0.9 : 1), wd = info[v].S * sc, y0 = heightAt(x, z) - info[v].trunk * sc * 0.0 - 0.8, rl = Math.hypot(x, z), cx = -z / rl * wd / 2, cz = x / rl * wd / 2;
        const k = rr(0.85, 1.05), tr = k * rr(0.95, 1.05), tg = k * rr(0.97, 1.06), tb = k * rr(0.92, 1.02), flip = rnd() < 0.5, u0 = v / TN.length, u1 = (v + 1) / TN.length;
        pos.push(x - cx, y0, z - cz, x + cx, y0, z + cz, x + cx, y0 + wd, z + cz, x - cx, y0 + wd, z - cz);
        uv.push(flip ? u1 : u0, 0, flip ? u0 : u1, 0, flip ? u0 : u1, 1, flip ? u1 : u0, 1); for (let q = 0; q < 4; q++) col.push(tr, tg, tb);
        idx.push(vb, vb + 1, vb + 2, vb, vb + 2, vb + 3); vb += 4; cardTris += 2;
      }
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); cg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); cg.setIndex(idx);
      const cm = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ map: rt.texture, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true })); cm.frustumCulled = false; root.add(cm);
    }
  } catch (e) { console.warn('[env] distant tree cards skipped:', e?.message || e); }

  // ---------- sky, fog, light ----------
  const HAZE = new THREE.Color('#d7e6c6');
  scene.fog = new THREE.Fog(HAZE, 12, 62);
  { const c = document.createElement('canvas'); c.width = 4; c.height = 256; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#5a9ad8'); gr.addColorStop(0.45, '#a8d2ee'); gr.addColorStop(0.75, '#f3efcf'); gr.addColorStop(1, '#d7e6c6'); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t; }
  const hemi = new THREE.HemisphereLight('#c4dcff', '#98a45a', 1.25); root.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.7);
  const dir = new THREE.Vector3(-0.35, 0.8, -0.48).normalize();
  sun.position.copy(dir).multiplyScalar(60); sun.target.position.set(0, 0, 0);
  sun.castShadow = !low; sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 5, far: 130 }); sun.shadow.bias = -0.0007; sun.shadow.normalBias = 0.05; sun.shadow.radius = 4;
  root.add(sun, sun.target);

  // ---------- ambient pollen ----------
  const pollenU = { value: 0 };
  { const N = 110, pos = new Float32Array(N * 3), ph = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = rr(-14, 14); pos[i * 3 + 1] = rr(0.3, 3.2); pos[i * 3 + 2] = rr(-14, 14); ph[i] = rnd() * 6.28; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: pollenU, scale: { value: 420 * (renderer.getPixelRatio?.() || 1) / 2 } },
      vertexShader: `attribute float ph; uniform float t; uniform float scale; varying float a; void main(){ vec3 p = position; p.x += sin(t*0.4+ph)*1.2; p.y += sin(t*0.7+ph*2.0)*0.4; p.z += cos(t*0.3+ph)*1.0;
        vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv; gl_PointSize = scale*0.05/-mv.z*(0.6+0.4*sin(t*2.0+ph)); a = 0.5+0.5*sin(t*1.5+ph*3.0); }`,
      fragmentShader: `varying float a; void main(){ float d = length(gl_PointCoord-0.5)*2.0; float f = smoothstep(1.0,0.0,d); gl_FragColor = vec4(1.0,0.93,0.6,f*f*a*0.8); }` });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; root.add(pts); }

  const arenaCenter = new THREE.Vector3(0, 0, 0);
  // Hero left, monster right and a little behind: a lane across the screen for the camera that looks from +Z toward -Z.
  const spawn = { hero: new THREE.Vector3(SPAWN_H[0], 0, SPAWN_H[1]), monster: new THREE.Vector3(SPAWN_M[0], 0, SPAWN_M[1]) };
  return {
    update(dt, t) { windU.value = t; pollenU.value = t; },
    arenaCenter, spawn, heightAt, sun, root, arenaRadius: ARENA_R,
    stats: { staticTris: staticInfo.tris, staticMeshes: staticInfo.meshes, grassTris, grassMeshes, flowerTris, cardTris, byMn, groundTris: GN * GN * 2, skipped }
  };
}
