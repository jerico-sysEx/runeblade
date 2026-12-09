// Procedural Runeblade monsters (Meadow, Forest), ported from concepts/monsters.js.
// Every builder returns { root, update(t) }. Creatures face +z.
import * as THREE from 'three';
import { toonify, glowSprite } from '../fx/toon.js';

const PI = Math.PI;
const stdMat = c => new THREE.MeshStandardMaterial({ color: c });
export const sph = (r, w = 20, h = 14) => new THREE.SphereGeometry(r, w, h);
export const cyl = (rt, rb, h, seg = 14) => new THREE.CylinderGeometry(rt, rb, h, seg);
export const cone = (r, h, seg = 10) => new THREE.ConeGeometry(r, h, seg);
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// mk: mesh from geometry; the scale is baked into the geometry so outlines stay even.
export function mk(parent, geo, color, { p = [0, 0, 0], r = [0, 0, 0], s = null, glow = false } = {}) {
  if (s) geo.scale(s[0], s[1], s[2]);
  const m = new THREE.Mesh(geo, stdMat(color));
  m.position.set(p[0], p[1], p[2]); m.rotation.set(r[0], r[1], r[2]);
  m.userData.glow = glow;
  if (parent) parent.add(m);
  return m;
}
export const grp = (parent, p = [0, 0, 0], r = [0, 0, 0]) => {
  const g = new THREE.Group(); g.position.set(p[0], p[1], p[2]); g.rotation.set(r[0], r[1], r[2]); if (parent) parent.add(g); return g;
};
// toon + outline, then turn meshes marked glow:true into unlit (bloom) materials without outline.
export function finish(root, { outline = 0.03 } = {}) {
  toonify(root, { outline });
  root.traverse(o => {
    if (o.isMesh && o.userData.glow) {
      o.material = new THREE.MeshBasicMaterial({ color: o.material.color.clone() });
      if (o.userData.outline) o.remove(o.userData.outline);
      o.castShadow = false;
    }
  });
  return root;
}

// Two angry chibi eyes + brows on a body front. z = surface depth.
function face(parent, { y, z, dx, r = 0.07, brow = 0x2a1c16, tilt = 0.5, eye = 0x17101c }) {
  for (const sx of [-1, 1]) {
    mk(parent, sph(r, 14, 10), eye, { p: [sx * dx, y, z], s: [0.85, 1.2, 0.5] });
    mk(parent, sph(r * 0.32, 8, 6), 0xffffff, { p: [sx * dx + r * 0.25, y + r * 0.45, z + r * 0.4] });
    mk(parent, box(r * 2.8, r * 0.6, r * 0.8), brow, { p: [sx * dx, y + r * 1.6, z + r * 0.1], r: [0, 0, sx * tilt] });
  }
}

/* ============================ MEADOW ============================ */

// Puffcap: indigo cap with sun-yellow spots on a cream stem, hops.
export function puffcap(ph = 0) {
  const root = new THREE.Group(), g = grp(root);
  mk(g, sph(0.44), 0xf3e4c4, { p: [0, 0.56, 0], s: [1, 1.05, 0.95] });
  const cap = grp(g, [0, 0.8, 0]);
  mk(cap, new THREE.SphereGeometry(0.7, 28, 14, 0, PI * 2, 0, PI / 2), 0x4a3fb0, { s: [1, 0.82, 1] });
  mk(cap, cyl(0.71, 0.71, 0.1, 28), 0x30277a, { p: [0, -0.01, 0] });
  for (const [th, fi, sz] of [[0.25, 0, 0.12], [0.8, 0.9, 0.11], [0.85, 2.2, 0.1], [0.8, 3.5, 0.12], [0.85, 4.8, 0.1], [0.5, 5.7, 0.09], [1.12, 1.6, 0.08], [1.1, 3.0, 0.08]]) {
    mk(cap, sph(sz, 12, 8), 0xffc93c, { p: [0.7 * Math.sin(th) * Math.cos(fi), 0.7 * 0.82 * Math.cos(th), 0.7 * Math.sin(th) * Math.sin(fi)], s: [1, 1, 1] });
  }
  face(g, { y: 0.5, z: 0.4, dx: 0.17, r: 0.075, brow: 0x5a4020, tilt: 0.55 });
  mk(g, sph(0.07, 10, 8), 0x3a1a1a, { p: [0, 0.33, 0.42], s: [1.5, 0.8, 0.5] });
  for (const sx of [-1, 1]) mk(g, cone(0.025, 0.09, 6), 0xffffff, { p: [sx * 0.05, 0.31, 0.45], r: [PI, 0, 0] });
  const feet = [-1, 1].map(sx => mk(g, sph(0.16, 12, 8), 0xb7864a, { p: [sx * 0.2, 0.1, 0.1], s: [1, 0.6, 1.3] }));
  finish(root, { outline: 0.03 });
  return {
    root,
    update(t) {
      const u = Math.abs(Math.sin(t * 3.2 + ph)), air = u;
      g.position.y = air * 0.5;
      const sy = 1 + 0.18 * air - 0.22 * Math.pow(1 - air, 6); g.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
      cap.rotation.x = -0.28 + Math.sin(t * 3.2 + ph + 1) * 0.05; cap.rotation.z = Math.sin(t * 3.2 + ph) * 0.1;
    },
  };
}

// Burrbit: round seed-burr ball with spikes, two leaf ears, tiny eyes; bounces and rocks.
export function burrbit(ph = 0) {
  const root = new THREE.Group(), g = grp(root);
  const b = grp(g, [0, 0.55, 0]);
  mk(b, sph(0.52, 24, 16), 0xa8743a);
  const n = 70, up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2, rr = Math.sqrt(1 - y * y), th = i * 2.399963;
    const d = new THREE.Vector3(Math.cos(th) * rr, y, Math.sin(th) * rr);
    if (d.z > 0.45 && d.y > -0.35 && d.y < 0.55) continue; // keep the face clear
    if (d.y > 0.78 && Math.abs(d.x) > 0.25) continue; // room for the ears
    const m = mk(b, cone(0.075, 0.3, 6), i % 3 ? 0x6e4524 : 0x8a5a2c, { p: [d.x * 0.58, d.y * 0.58, d.z * 0.58] });
    m.quaternion.setFromUnitVectors(up, d);
  }
  mk(b, sph(0.33, 16, 10), 0xf3d9a4, { p: [0, -0.02, 0.37], s: [1.05, 0.85, 0.5] });
  face(b, { y: 0.02, z: 0.53, dx: 0.13, r: 0.05, brow: 0x5a3a1a, tilt: 0.5 });
  mk(b, sph(0.04, 8, 6), 0x3a1a1a, { p: [0, -0.1, 0.55], s: [1.6, 0.8, 0.5] });
  const ears = [-1, 1].map(sx => {
    const pv = grp(b, [sx * 0.2, 0.46, 0], [0, 0, -sx * 0.55]);
    mk(pv, sph(0.2, 12, 10), 0x5fbf4a, { p: [0, 0.3, 0], s: [0.55, 1.5, 0.22] });
    mk(pv, sph(0.12, 10, 8), 0x9be06a, { p: [0, 0.3, 0.03], s: [0.3, 1.2, 0.2] });
    return pv;
  });
  const feet = [-1, 1].map(sx => mk(g, sph(0.12, 10, 8), 0x6e4524, { p: [sx * 0.22, 0.07, 0.2], s: [1, 0.6, 1.2] }));
  finish(root, { outline: 0.03 });
  return {
    root,
    update(t) {
      const w = t * 2.6 + ph, u = Math.abs(Math.sin(w));
      g.position.y = u * 0.45;
      const sy = 1 + 0.12 * u - 0.2 * Math.pow(1 - u, 6); g.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
      b.rotation.x = Math.cos(w) * 0.32; b.rotation.z = Math.sin(w * 0.5) * 0.08;
      ears.forEach((e, i) => { e.rotation.z = (i ? 1 : -1) * -0.55 + Math.sin(w * 2) * 0.18 * (i ? 1 : -1); });
    },
  };
}

// Mossback: boulder quadruped with a mossy, flowering back; slow stomp.
export function mossback() {
  const root = new THREE.Group(), g = grp(root);
  const body = grp(g, [0, 1.5, 0]);
  mk(body, sph(1.2, 28, 18), 0x8d8f94, { s: [1.15, 0.85, 1.5] });
  const mossGeo = new THREE.SphereGeometry(1.2, 28, 14, 0, PI * 2, 0, 1.0);
  mk(body, mossGeo, 0x4f9a3c, { s: [1.19, 0.88, 1.55] });
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * PI * 2, th = 1.0;
    mk(body, sph(0.17 + (i % 3) * 0.03, 10, 8), 0x4f9a3c, { p: [1.19 * 1.2 * Math.sin(th) * Math.cos(a), 1.2 * 0.88 * Math.cos(th) - 0.02, 1.55 * 1.2 * Math.sin(th) * Math.sin(a)] });
  }
  for (const [x, y, z, s] of [[-1.1, -0.1, -0.6, 0.3], [1.15, -0.25, 0.1, 0.34], [0.8, 0.3, -1.2, 0.28], [-0.7, 0.4, 0.9, 0.24]])
    mk(body, sph(s, 10, 8), 0x73757b, { p: [x, y, z], s: [1, 0.8, 1] });
  const bloom = [[0.3, 0.98, 0.35, 0xffffff], [-0.5, 0.9, -0.3, 0xff8fb8], [0.7, 0.8, -0.5, 0xffd34d], [-0.2, 0.95, 0.8, 0xffd34d], [0.1, 0.9, -0.9, 0xffffff], [-0.8, 0.75, 0.3, 0xff8fb8], [0.85, 0.75, 0.6, 0xc9a8ff]];
  const flowers = bloom.map(([x, y, z, c], i) => {
    const f = grp(body, [x, y * 1.2 * 0.88 + 0.12, z * 1.2]);
    mk(f, cyl(0.025, 0.03, 0.3, 6), 0x2f7a2c, { p: [0, 0.12, 0] });
    const h = grp(f, [0, 0.3, 0]);
    for (let k = 0; k < 5; k++) { const a = k / 5 * PI * 2; mk(h, sph(0.07, 8, 6), c, { p: [Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1] }); }
    mk(h, sph(0.06, 8, 6), 0xffa21f, { p: [0, 0.02, 0] });
    h.rotation.x = -0.4;
    return f;
  });
  for (const [x, z] of [[-0.9, -0.2], [0.5, -0.6], [-0.3, 0.5], [0.9, 0.4]]) mk(body, cone(0.08, 0.35, 5), 0x3f8a32, { p: [x, 1.02, z] });
  // head
  const head = grp(g, [0, 1.25, 1.75]);
  mk(head, sph(0.66, 22, 14), 0x7a7c82, { s: [1.05, 0.92, 1] });
  mk(head, sph(0.28, 10, 8), 0x4f9a3c, { p: [-0.3, 0.52, -0.1], s: [1, 0.6, 1] });
  for (const sx of [-1, 1]) {
    mk(head, sph(0.1, 10, 8), 0xffb347, { p: [sx * 0.3, 0.12, 0.58], glow: true });
    mk(head, box(0.34, 0.1, 0.16), 0x55575c, { p: [sx * 0.3, 0.3, 0.55], r: [0, 0, sx * 0.4] });
    mk(head, cone(0.1, 0.42, 8), 0xf0e6cf, { p: [sx * 0.38, -0.3, 0.55], r: [-0.3, 0, -sx * 0.25] });
  }
  mk(head, sph(0.09, 8, 6), 0x2a2a2e, { p: [0, -0.08, 0.64], s: [2, 0.7, 0.6] });
  // legs
  const legs = [[-0.85, 1.0], [0.85, 1.0], [-0.85, -1.0], [0.85, -1.0]].map(([x, z]) => {
    const l = grp(g, [x, 0.9, z]);
    mk(l, cyl(0.42, 0.5, 0.9, 12), 0x75777c, { p: [0, -0.45, 0] });
    mk(l, sph(0.5, 12, 8), 0x5f6166, { p: [0, -0.85, 0.08], s: [1, 0.42, 1.2] });
    return l;
  });
  finish(root, { outline: 0.045 });
  return {
    root,
    update(t) {
      const c = (t % 2.8) / 2.8; // stomp cycle
      let lift = 0, dip = 0;
      if (c < 0.3) lift = Math.sin(c / 0.3 * PI / 2); else if (c < 0.38) lift = 1 - (c - 0.3) / 0.08; else dip = Math.max(0, 1 - (c - 0.38) / 0.12) * 0.1;
      legs[1].position.y = 0.9 + lift * 0.45; legs[1].rotation.x = -lift * 0.4;
      legs[0].position.y = 0.9 + Math.max(0, lift - 0.6) * 0.15;
      g.position.y = -dip; g.rotation.z = Math.sin(t * 1.1) * 0.012 + (lift > 0.3 ? 0.02 : 0);
      head.rotation.x = Math.sin(t * 1.4) * 0.05 + lift * -0.08 + dip * 0.9;
      flowers.forEach((f, i) => { f.rotation.z = Math.sin(t * 2 + i) * 0.08 + dip * 0.4 * (i % 2 ? 1 : -1); });
    },
  };
}

/* ============================ FOREST ============================ */

function bark(g, elder) {
  const col = elder ? 0x4a2e1e : 0x7a4a2a, dark = elder ? 0x2d1a10 : 0x4e2e18;
  const trunkH = elder ? 1.5 : 1.1;
  mk(g, cyl(elder ? 0.6 : 0.5, elder ? 0.78 : 0.62, trunkH, 18), col, { p: [0, 0.35 + trunkH / 2, 0] });
  mk(g, cyl(elder ? 0.66 : 0.56, elder ? 0.62 : 0.52, 0.14, 18), dark, { p: [0, 0.35 + trunkH * 0.72, 0] });
  for (const a of [-2.4, -1.9, 2.0, 2.5, 3.0, -3.0, 1.55 * 1.6]) {
    const rr = elder ? 0.72 : 0.6;
    mk(g, box(0.05, trunkH * 0.6, 0.05), dark, { p: [Math.sin(a) * rr, 0.35 + trunkH * 0.5, Math.cos(a) * rr], r: [0, a, 0.06] });
  }
  return trunkH;
}

// Barkling (and Elder Barkling when elder=true).
export function barkling(elder = false, ph = 0) {
  const root = new THREE.Group(), g = grp(root);
  const trunkH = bark(g, elder);
  const top = 0.35 + trunkH;
  const eyeC = elder ? 0xff8a2a : 0xb6ff4a, leaf = elder ? [0x2a6b5a, 0x1f5a52, 0x3a7d5a] : [0x3fa56a, 0x2f8a5a, 0x56c070];
  // legs
  const legs = [-1, 1].map(sx => {
    const l = grp(g, [sx * (elder ? 0.36 : 0.28), 0.38, 0.05]);
    mk(l, cyl(0.15, 0.2, 0.4, 8), 0x5a361e, { p: [0, -0.18, 0] });
    mk(l, sph(0.22, 10, 8), 0x4e2e18, { p: [0, -0.34, 0.1], s: [1, 0.55, 1.4] });
    return l;
  });
  // face
  const fz = elder ? 0.7 : 0.58, fy = top - (elder ? 0.5 : 0.35);
  for (const sx of [-1, 1]) {
    mk(g, sph(0.15, 12, 8), 0x1a1108, { p: [sx * 0.22, fy, fz - 0.03], s: [1, 1.15, 0.4] });
    mk(g, sph(0.075, 10, 8), eyeC, { p: [sx * 0.22, fy - 0.01, fz + 0.02], glow: true });
    mk(g, box(0.34, 0.09, 0.14), dark(elder), { p: [sx * 0.22, fy + 0.2, fz - 0.01], r: [0, 0, sx * 0.5] });
  }
  for (let i = 0; i < 5; i++) mk(g, box(0.06, 0.1, 0.05), 0x1a1108, { p: [(i - 2) * 0.09, fy - 0.3 + (i % 2) * 0.05, fz - 0.03] });
  for (const sx of [-1, 1]) mk(g, cone(0.04, 0.09, 5), 0xf0e6cf, { p: [sx * 0.09, fy - 0.38, fz - 0.02], r: [PI, 0, 0] });
  // crown
  const crown = grp(g, [0, top + 0.02, 0]);
  const nl = elder ? 9 : 8;
  for (let i = 0; i < nl; i++) {
    const a = i / nl * PI * 2, lg = grp(crown, [0, 0, 0], [0, -a, 0]);
    const pv = grp(lg, [0.22, 0, 0], [0, 0, -(0.55 + (i % 2) * 0.35)]);
    const L = (elder ? 0.95 : 0.8) * (0.85 + (i % 3) * 0.12);
    mk(pv, cone(0.22, L, 5), leaf[i % 3], { p: [0, L / 2, 0], s: [1, 1, 0.38] });
  }
  mk(crown, cone(0.18, 0.7, 5), leaf[2], { p: [0, 0.3, 0], s: [1, 1, 0.5] });
  if (elder) {
    for (const [sx, tl] of [[-1, 0.5], [1, 0.5], [-1, 0.95], [1, 0.95]]) {
      const pv = grp(crown, [sx * 0.3, 0, -0.15], [0, 0, -sx * tl]);
      mk(pv, cyl(0.04, 0.09, 1.2, 6), dark(true), { p: [0, 0.6, 0] });
      mk(pv, cone(0.05, 0.4, 5), dark(true), { p: [-sx * 0.12, 1.3, 0], r: [0, 0, sx * 0.5] });
    }
  }
  // arms
  const arms = [-1, 1].map(sx => {
    const sh = grp(g, [sx * (elder ? 0.7 : 0.55), top - (elder ? 0.45 : 0.3), 0]);
    if (!elder) {
      sh.rotation.z = sx * 0.95;
      mk(sh, cyl(0.06, 0.1, 0.6, 7), 0x5a361e, { p: [0, -0.3, 0] });
      for (let k = 0; k < 3; k++) mk(sh, cone(0.035, 0.2, 5), 0x5a361e, { p: [(k - 1) * 0.06, -0.68, 0], r: [0, 0, (k - 1) * 0.5] });
      mk(sh, sph(0.1, 8, 6), 0x56c070, { p: [0.0, -0.4, 0.08], s: [0.6, 1.2, 0.3] });
    } else {
      sh.rotation.z = sx * 1.5;
      mk(sh, cyl(0.1, 0.17, 1.35, 8), 0x3a2216, { p: [0, -0.68, 0] });
      mk(sh, sph(0.2, 10, 8), 0x2d1a10, { p: [0, 0, 0] });
      const el = grp(sh, [0, -1.35, 0], [0, 0, -sx * 1.05]);
      mk(el, cyl(0.07, 0.11, 1.2, 8), 0x3a2216, { p: [0, -0.6, 0] });
      for (let k = 0; k < 4; k++) {
        const f = grp(el, [(k - 1.5) * 0.07, -1.2, 0], [0, 0, (k - 1.5) * 0.4]);
        mk(f, cone(0.045, 0.5, 5), 0x2d1a10, { p: [0, -0.22, 0], r: [PI, 0, 0] });
      }
      mk(sh, box(0.04, 0.3, 0.05), 0xffa030, { p: [0.0, -0.5, 0.11], r: [0, 0, 0.3], glow: true });
    }
    return sh;
  });
  if (elder) {
    // glowing cracks
    for (const [a, y0] of [[-0.55, 0.0], [0.5, 0.15], [0.0, -0.55], [-1.2, -0.2], [1.25, -0.1]]) {
      const rr = 0.8;
      for (let k = 0; k < 4; k++) {
        const zig = (k % 2 ? 1 : -1) * 0.05;
        mk(g, box(0.045, 0.2, 0.03), 0xffa030, { p: [Math.sin(a) * rr + zig * Math.cos(a), top - 0.9 + y0 + k * 0.17, Math.cos(a) * rr - zig * Math.sin(a)], r: [0, a, (k % 2 ? 1 : -1) * 0.4], glow: true });
      }
    }
  } else {
    for (const [x, y, z, s] of [[-0.45, 0.85, 0.3, 0.1], [0.4, 0.7, 0.35, 0.08]]) mk(g, sph(s, 8, 6), 0x5a361e, { p: [x, y, z], s: [1, 1, 0.6] });
  }
  finish(root, { outline: elder ? 0.04 : 0.032 });
  if (elder) root.scale.setScalar(1.6);
  return {
    root,
    update(t) {
      const w = t * (elder ? 1.1 : 2.0) + ph;
      g.rotation.z = Math.sin(w) * (elder ? 0.035 : 0.07);
      g.position.y = Math.abs(Math.sin(w)) * (elder ? 0.04 : 0.08);
      crown.rotation.y = Math.sin(w * 0.7) * 0.25; crown.rotation.z = Math.sin(w * 1.3) * 0.05;
      arms.forEach((a, i) => { const s = i ? 1 : -1; a.rotation.z = s * ((elder ? 1.5 : 0.95) + Math.sin(w + i) * 0.1); });
    },
  };
}
const dark = elder => elder ? 0x2d1a10 : 0x4e2e18;

// Gloomwisp: lantern with a glowing violet core, bobbing, with a curling glow tail.
export function gloomwisp(ph = 0) {
  const root = new THREE.Group(), g = grp(root, [0, 1.5, 0]);
  const iron = 0x2b3445;
  mk(g, cone(0.5, 0.36, 8), iron, { p: [0, 0.68, 0] });
  mk(g, cyl(0.14, 0.18, 0.1, 8), iron, { p: [0, 0.9, 0] });
  mk(g, new THREE.TorusGeometry(0.15, 0.035, 8, 16), iron, { p: [0, 1.07, 0], r: [0, 0, 0] });
  mk(g, cyl(0.52, 0.52, 0.08, 14), iron, { p: [0, 0.5, 0] });
  mk(g, cyl(0.5, 0.36, 0.08, 14), iron, { p: [0, -0.46, 0] });
  mk(g, cone(0.36, 0.34, 8), iron, { p: [0, -0.68, 0], r: [PI, 0, 0] });
  mk(g, sph(0.1, 8, 6), iron, { p: [0, -0.9, 0] });
  for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4; mk(g, cyl(0.035, 0.035, 0.96, 6), iron, { p: [Math.sin(a) * 0.46, 0.02, Math.cos(a) * 0.46] }); }
  mk(g, sph(0.4, 18, 14), 0xdcd0ff, { glow: true });
  mk(g, sph(0.34, 14, 10), 0xffffff, { glow: true });
  // face on the core, seen through the front bars
  for (const sx of [-1, 1]) {
    mk(g, sph(0.075, 10, 8), 0x2a1650, { p: [sx * 0.16, 0.08, 0.31], s: [0.8, 1.3, 0.4], r: [0, 0, 0] });
    mk(g, box(0.22, 0.06, 0.05), 0x2a1650, { p: [sx * 0.16, 0.22, 0.35], r: [0, 0, sx * 0.5], glow: true }).material.color.set(0x2a1650);
  }
  mk(g, sph(0.07, 8, 6), 0x2a1650, { p: [0, -0.12, 0.36], s: [1.8, 0.6, 0.4] });
  finish(root, { outline: 0.03 });
  const halo = glowSprite(0xa77bff, 2.8); g.add(halo);
  const halo2 = glowSprite(0xe8dcff, 1.3); g.add(halo2);
  const trail = [];
  for (let i = 0; i < 12; i++) { const s = glowSprite(i < 5 ? 0x9b6bff : 0x6f4fd8, 1); s.material.opacity = 1; root.add(s); trail.push(s); }
  return {
    root,
    update(t) {
      const w = t * 1.7 + ph;
      g.position.y = 1.55 + Math.sin(w) * 0.17; g.rotation.z = Math.sin(w * 0.8) * 0.08; g.rotation.x = Math.cos(w * 0.9) * 0.05;
      halo.material.opacity = 0.75 + Math.sin(t * 5 + ph) * 0.15; halo.scale.setScalar(2.8 + Math.sin(t * 3 + ph) * 0.25);
      trail.forEach((s, i) => {
        const k = (i + 1) / trail.length;
        s.position.set(0.25 + k * 1.35 + Math.sin(w * 1.5 - i * 0.7) * 0.07, g.position.y + 0.1 - k * 0.6 + Math.sin(w * 1.5 - i * 0.7) * 0.18 * k, -0.15 - k * 0.55);
        s.scale.setScalar(0.8 * (1 - k * 0.8)); s.material.opacity = 0.9 * (1 - k * 0.85);
      });
    },
  };
}
