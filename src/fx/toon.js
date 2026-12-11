// Toon shading, outlines, glow sprites, palette recolor (from concepts/base.js).
import * as THREE from 'three';

let ramp;
export function toonRamp() {
  if (ramp) return ramp;
  ramp = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  return ramp;
}

// Toon material from a loaded (glTF) material. inputs (readiness step 5):
//   'legacy' (default): base colour map + factor, transparent, opacity. The look of every KayKit asset in the game today.
//   'gltf': the material contract for new assets. Also keeps vertex colours (COLOR_0, only when the geometry has them), emissive colour,
//     map and strength, ambient occlusion map (glTF occlusionTexture) and strength, alpha MASK (alphaTest), alpha BLEND depth write,
//     and double-sided only for MASK / BLEND materials (cards: hair, leaves). Opaque double-sided meshes stay front-sided (cheaper, same look).
//   normalMaps: true adds the normal map (off by default: costs a texture read and tangent work per pixel on the phone).
//   Not kept: metallic / roughness (the toon ramp has no specular), clearcoat and other extensions.
function toonMaterial(old, geometry, inputs, normalMaps) {
  const p = { map: old.map || null, color: old.color ? old.color.clone() : 0xffffff, gradientMap: toonRamp(), transparent: old.transparent, opacity: old.opacity };
  if (inputs === 'gltf') {
    const alpha = old.alphaTest > 0 || old.transparent;
    Object.assign(p, {
      vertexColors: !!(old.vertexColors && geometry.attributes.color),
      emissive: old.emissive ? old.emissive.clone() : 0x000000, emissiveMap: old.emissiveMap || null, emissiveIntensity: old.emissiveIntensity ?? 1,
      aoMap: old.aoMap || null, aoMapIntensity: old.aoMapIntensity ?? 1,
      alphaTest: old.alphaTest || 0, depthWrite: old.depthWrite, side: alpha ? old.side : THREE.FrontSide,
    });
    if (normalMaps && old.normalMap) Object.assign(p, { normalMap: old.normalMap, normalScale: old.normalScale.clone() });
  }
  return new THREE.MeshToonMaterial(p);
}

// Replace mesh materials with toon materials and add an inverted-hull outline (works for skinned meshes).
// Meshes already toonified (userData.toon, for example a weapon attached before) are skipped.
// outlineMask { thinBones, factor } (readiness step 6): on a skinned mesh the hull of a vertex is `factor` times as wide where its skin weights sit on
// the thin bones (names as in the file). The weights are turned into the geometry attribute 'outlineW' once (the geometry may be shared: idempotent).
export function toonify(root, { outline = 0.02, outlineColor = 0x15121c, castShadow = true, inputs = 'legacy', normalMaps = false, outlineMask = null } = {}) {
  const meshes = []; root.traverse(o => { if (o.isMesh && !o.userData.isOutline && !o.userData.toon) meshes.push(o); });
  for (const m of meshes) {
    m.material = toonMaterial(m.material, m.geometry, inputs, normalMaps); m.userData.toon = true;
    m.castShadow = castShadow; m.receiveShadow = true;
    if (outline > 0) {
      const masked = !!(outlineMask && m.isSkinnedMesh && outlineWeights(m, outlineMask));
      const om = outlineMaterial(outline, outlineColor, masked);
      const o = m.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, om) : new THREE.Mesh(m.geometry, om);
      if (m.isSkinnedMesh) o.bind(m.skeleton, m.bindMatrix);
      o.castShadow = false; o.userData.isOutline = true; o.visible = m.visible; o.frustumCulled = m.frustumCulled;
      m.add(o); m.userData.outline = o;
    }
  }
  return root;
}
// Per-vertex outline width factor (1 = full hull, `factor` = on the thin bones) from the skin weights, as geometry attribute 'outlineW'. False: no skin data.
function outlineWeights(mesh, { thinBones, factor }) {
  const g = mesh.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight; if (!si || !sw) return false;
  const key = thinBones.join() + ':' + factor;
  if (g.attributes.outlineW && g.userData.outlineMaskKey === key) return true;
  const thin = new Set(thinBones.map(n => THREE.PropertyBinding.sanitizeNodeName(n))), isThin = mesh.skeleton.bones.map(b => thin.has(b.name));
  const a = new Float32Array(si.count);
  for (let i = 0; i < si.count; i++) {
    let w = 0; for (let c = 0; c < 4; c++) if (isThin[si.getComponent(i, c)]) w += sw.getComponent(i, c);
    a[i] = 1 - (1 - factor) * Math.min(1, w);
  }
  g.setAttribute('outlineW', new THREE.BufferAttribute(a, 1)); g.userData.outlineMaskKey = key;
  return true;
}
const outlineCache = new Map();
// masked: the variant that reads the 'outlineW' attribute; only for meshes that have it (a missing attribute reads 0 in WebGL = no hull).
export function outlineMaterial(width = 0.02, color = 0x15121c, masked = false) {
  const k = width + ':' + color + (masked ? ':m' : '');
  if (outlineCache.has(k)) return outlineCache.get(k);
  const om = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  om.onBeforeCompile = sh => {
    if (masked) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float outlineW;');
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(normal) * ${width.toFixed(4)}${masked ? ' * outlineW' : ''};`);
  };
  om.customProgramCacheKey = () => 'outline' + width + (masked ? 'm' : '');
  outlineCache.set(k, om);
  return om;
}

export function setVisible(root, name, v) {
  root.traverse(o => { if (o.name === name) { o.visible = v; if (o.userData.outline) o.userData.outline.visible = v; } });
}

// Recolor a palette texture: fn(r,g,b) 0..255 -> [r,g,b] | null (keep).
export function recolorTexture(tex, fn) {
  const img = tex.image, c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) { const r = fn(d.data[i], d.data[i + 1], d.data[i + 2]); if (r) { d.data[i] = r[0]; d.data[i + 1] = r[1]; d.data[i + 2] = r[2]; } }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.flipY = tex.flipY; t.colorSpace = tex.colorSpace; t.magFilter = tex.magFilter; t.minFilter = tex.minFilter;
  return t;
}

let glowTex;
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return (glowTex = new THREE.CanvasTexture(c));
}
export function glowSprite(color, size = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size); return s;
}
