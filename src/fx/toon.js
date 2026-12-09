// Toon shading, outlines, glow sprites, palette recolor (from concepts/base.js).
import * as THREE from 'three';

let ramp;
export function toonRamp() {
  if (ramp) return ramp;
  ramp = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  return ramp;
}

// Replace mesh materials with toon materials and add an inverted-hull outline (works for skinned meshes).
export function toonify(root, { outline = 0.02, outlineColor = 0x15121c, castShadow = true } = {}) {
  const meshes = []; root.traverse(o => { if (o.isMesh && !o.userData.isOutline) meshes.push(o); });
  for (const m of meshes) {
    const old = m.material;
    m.material = new THREE.MeshToonMaterial({ map: old.map || null, color: old.color ? old.color.clone() : 0xffffff, gradientMap: toonRamp(), transparent: old.transparent, opacity: old.opacity });
    m.castShadow = castShadow; m.receiveShadow = true;
    if (outline > 0) {
      const om = outlineMaterial(outline, outlineColor);
      const o = m.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, om) : new THREE.Mesh(m.geometry, om);
      if (m.isSkinnedMesh) o.bind(m.skeleton, m.bindMatrix);
      o.castShadow = false; o.userData.isOutline = true; o.visible = m.visible; o.frustumCulled = m.frustumCulled;
      m.add(o); m.userData.outline = o;
    }
  }
  return root;
}
const outlineCache = new Map();
export function outlineMaterial(width = 0.02, color = 0x15121c) {
  const k = width + ':' + color;
  if (outlineCache.has(k)) return outlineCache.get(k);
  const om = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  om.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(normal) * ${width.toFixed(4)};`); };
  om.customProgramCacheKey = () => 'outline' + width;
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
