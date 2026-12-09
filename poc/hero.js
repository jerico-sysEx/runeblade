// Runeblade PoC hero: anime chibi Rune Knight with a two-handed rune greatsword.
//
// Contract (ART.md): createHero({ scene, renderer }) → { root, update(dt), play(name, { loop, fade, timeScale }) → duration,
//   names, weaponTipWorld(out), weaponBaseWorld(out), setHair(i), setHairColor(hex), hairStyles, height }.
// Additive, optional for main.js:
//   setTimeScale(s)  global animation speed (mixer + procedural layers + spring hair keep running). For a hit-stop:
//                    hero.setTimeScale(0.05) on the hit frame, then hero.setTimeScale(1) 40-60 ms later
//                    (or call hero.hitStop(0.05) which does both from hero.update). Clip durations returned by play()
//                    do not include a hit-stop, so main.js timers that use real time stay as they are.
//   hitStop(sec)     freeze the pose for `sec` seconds of real time (measured in update(dt)).
// Gameplay timing is unchanged: attack1/2/3 keep their durations (hit at 40 %), cast keeps 0.933 s with the
// sword planted at 0.22 s (the Rune Rupture burst time in fx.js).
//
// Body: slim game VRM (assets/hero/hero.vrm, baked by equip/hero/slim-vrm.mjs from the Seed-san stand-in,
// VirtualCast, credit in CREDITS.md), three-vrm MToon. Chibi proportions from uniform bone scales.
// Motion: KayKit Adventurers (CC0) clips retargeted at load (world-space rest-pose deltas, see retargetClip), plus
// procedural layers solved each frame after the mixer:
//   - sword pose: hand-driven (attacks, hit, dodge, death) or authored in body space (idle / walk guard,
//     run shoulder carry, cast raise-and-plant), blended by the action weights;
//   - two-bone IK: right arm to the authored sword pose, left hand on the grip (`grip_L`) in every clip;
//   - idle breathing and weight shift, attack wind-up / follow-through twist, cast crouch.
// Armour and sword are one skinned mesh on the shared equipment atlas (1 draw + 1 outline).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, MToonMaterial, MToonMaterialOutlineWidthMode } from '@pixiv/three-vrm';

const HERO_DIR = new URL('./assets/hero/', import.meta.url).href;
const EQUIP_DIR = new URL('./assets/equip/', import.meta.url).href;

const PAL = {
  steel: 0x2b3550, steel2: 0x4a5876, crimson: 0xb3122e, gold: 0xe7b85a, leather: 0x5a3a2a,
  shade: 0x6a4a78, outline: 0x3a2418, rim: 0xffe2b8,
};

// Hair presets (index → colour); setHairColor takes any hex.
const HAIR_COLORS = [0x4a0f1b, 0xb4b8c6]; // crimson-black, ash-silver

// Uniform local scales on raw humanoid bones (uniform → no shear when the child rotates).
const CHIBI = {
  hips: 1.0, spine: 0.86, chest: 1.0, neck: 0.85, head: 2.0,
  leftUpperLeg: 0.66, rightUpperLeg: 0.66, leftFoot: 1.12, rightFoot: 1.12,
  leftUpperArm: 0.86, rightUpperArm: 0.86, leftHand: 1.0, rightHand: 1.0,
};

// KayKit rig → VRM humanoid.
const KK_MAP = {
  hips: 'hips', spine: 'spine', chest: 'chest', head: 'head',
  leftUpperArm: 'upperarml', leftLowerArm: 'lowerarml', leftHand: 'handl',
  rightUpperArm: 'upperarmr', rightLowerArm: 'lowerarmr', rightHand: 'handr',
  leftUpperLeg: 'upperlegl', leftLowerLeg: 'lowerlegl', leftFoot: 'footl', leftToes: 'toesl',
  rightUpperLeg: 'upperlegr', rightLowerLeg: 'lowerlegr', rightFoot: 'footr', rightToes: 'toesr',
};
const DIR_CHILD = {
  leftUpperArm: 'leftLowerArm', leftLowerArm: 'leftHand', rightUpperArm: 'rightLowerArm', rightLowerArm: 'rightHand',
  leftUpperLeg: 'leftLowerLeg', leftLowerLeg: 'leftFoot', rightUpperLeg: 'rightLowerLeg', rightLowerLeg: 'rightFoot',
  leftFoot: 'leftToes', rightFoot: 'rightToes',
};
const DIR_INHERIT = { leftHand: 'leftLowerArm', rightHand: 'rightLowerArm', leftToes: 'leftFoot', rightToes: 'rightFoot' };

// Contract name → KayKit clip, trim window (s) and speed. Durations are gameplay timing: do not change.
//   attack1 0.767 s, attack2 0.962 s, attack3 1.172 s (hit at 40 %), cast 0.933 s (sword planted at 0.22 s).
const CLIPS = {
  idle: { src: '2H_Melee_Idle', loop: true },
  walk: { src: 'Walking_A', loop: true, inPlace: true, upper: '2H_Melee_Idle', upperSpine: 0.6 },
  run: { src: 'Running_A', loop: true, inPlace: true, upper: '2H_Melee_Idle', upperSpine: 0.85 },
  attack1: { src: '2H_Melee_Attack_Slice', to: 0.92, speed: 1.2 },
  attack2: { src: '2H_Melee_Attack_Chop', from: 0.3, to: 1.55, speed: 1.3 },
  attack3: { src: '2H_Melee_Attack_Spin', to: 1.7, speed: 1.45 },
  // cast: steady 2H stance as the base (same 0.933 s as Spellcast_Shoot); the raise-and-plant is procedural
  cast: { src: '2H_Melee_Idle', to: 0.9333 },
  dodge: { src: 'Dodge_Forward', inPlace: true },
  hit: { src: 'Hit_A' },
  death: { src: 'Death_A' },
};
const NAMES = Object.keys(CLIPS);
const CAST_PLANT = 0.22;

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _m = new THREE.Matrix4();
const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const ramp = (t, a, b) => smooth((t - a) / (b - a));

function loader() {
  const l = new GLTFLoader();
  l.register(p => new VRMLoaderPlugin(p, { autoUpdateHumanBones: true }));
  return l;
}

// ---------- hair recolour (runtime: hair colour is a player choice) ----------
function canvasTex(src, canvas) {
  const t = src.clone(); t.image = canvas; t.source = new THREE.Source(canvas); t.needsUpdate = true; return t;
}
function recolorHair(tex, hex, cache) {
  if (cache.has(hex)) return cache.get(hex);
  if (!cache.base) {
    const img = tex.image; const w = img.width, h = img.height;
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const p = g.getImageData(0, 0, w, h).data; let lo = 1, hi = 0; const L = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) { const l = (0.3 * p[i * 4] + 0.59 * p[i * 4 + 1] + 0.11 * p[i * 4 + 2]) / 255; L[i] = l; lo = Math.min(lo, l); hi = Math.max(hi, l); }
    cache.base = { L, w, h, lo, hi };
  }
  const { L, w, h, lo, hi } = cache.base;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const d = g.createImageData(w, h); const p = d.data;
  const base = new THREE.Color(hex); const hsl = {}; base.getHSL(hsl);
  const dark = new THREE.Color().setHSL((hsl.h + 0.985) % 1, Math.min(1, hsl.s * 0.9), hsl.l * (0.22 + 0.45 * hsl.l));
  const light = new THREE.Color().setHSL((hsl.h + 0.01) % 1, hsl.s * 0.9, Math.min(0.9, hsl.l * 1.5 + 0.06));
  const tmp = new THREE.Color();
  for (let i = 0; i < w * h; i++) {
    const t = Math.pow((L[i] - lo) / Math.max(1e-4, hi - lo), 1.35);
    if (t < 0.5) tmp.copy(dark).lerp(base, t * 2); else tmp.copy(base).lerp(light, (t - 0.5) * 2);
    tmp.convertLinearToSRGB?.();
    p[i * 4] = tmp.r * 255; p[i * 4 + 1] = tmp.g * 255; p[i * 4 + 2] = tmp.b * 255; p[i * 4 + 3] = 255;
  }
  g.putImageData(d, 0, 0); const t = canvasTex(tex, c); cache.set(hex, t); return t;
}

// ---------- materials ----------
function eachMToon(root, fn) {
  root.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) if (m.isMToonMaterial) fn(m, o); });
}
function baseName(m) { return m.name.replace(/ \(Outline\)$/, ''); }
const RIM = { color: PAL.rim, power: 2.0, lift: 0.12, mix: 0.3 };

function styleMaterials(vrm) {
  const shade = new THREE.Color(PAL.shade), outline = new THREE.Color(PAL.outline);
  eachMToon(vrm.scene, m => {
    const n = baseName(m);
    if (n !== 'eye') {
      const sk = n === 'body_bake';
      m.shadeColorFactor.copy(sk ? new THREE.Color(0.93, 0.62, 0.6) : shade.clone().lerp(new THREE.Color(1, 1, 1), 0.28));
      m.shadingToonyFactor = 0.86; m.shadingShiftFactor = sk ? -0.15 : -0.05;
      // warm rim so the hero separates from the grass (view fresnel, half lit by the scene light)
      m.parametricRimColorFactor.set(RIM.color).multiplyScalar(sk ? 0.35 : 0.85);
      m.parametricRimFresnelPowerFactor = RIM.power; m.parametricRimLiftFactor = RIM.lift; m.rimLightingMixFactor = RIM.mix;
      m.matcapFactor?.set?.(0, 0, 0);
    }
    if (m.isOutline || /Outline/.test(m.name)) {
      m.outlineWidthMode = MToonMaterialOutlineWidthMode.ScreenCoordinates;
      m.outlineWidthFactor = 0.0062;
      m.outlineColorFactor.copy(outline); m.outlineLightingMixFactor = 0.35;
    }
    m.needsUpdate = true;
  });
}

// ---------- chibi ----------
function applyChibi(vrm) {
  const h = vrm.humanoid;
  for (const [b, s] of Object.entries(CHIBI)) { const n = h.getRawBoneNode(b); if (n) n.scale.multiplyScalar(s); }
  vrm.scene.updateMatrixWorld(true);
  const sbm = vrm.springBoneManager;
  if (sbm) {
    for (const grp of sbm.colliderGroups) for (const c of grp.colliders) {
      const s = c.getWorldScale(_v).x; if (c.shape.radius != null) c.shape.radius *= s;
    }
    for (const j of sbm.joints) j.settings.hitRadius *= j.bone.getWorldScale(_v).x;
    sbm.setInitState();
  }
}

// Lowest skinned vertex of the body to put the soles on y = 0.
function soleY(vrm) {
  let min = Infinity; const p = new THREE.Vector3();
  vrm.scene.updateMatrixWorld(true);
  vrm.scene.traverse(o => {
    if (!o.isSkinnedMesh || ![].concat(o.material).some(m => /wear_atlas/.test(m.name))) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += 2) { o.getVertexPosition(i, p); o.localToWorld(p); if (p.y < min) min = p.y; }
  });
  return min;
}

// ---------- retargeting ----------
const UPPER = new Set(['spine', 'chest', 'neck', 'head', 'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand']);

function sampleKayKit(kk, rest, mixer, t) {
  const { scene: ks, bones: kb, R0, kdir } = kk;
  mixer.setTime(t); ks.updateMatrixWorld(true);
  const W = {}, loc = {};
  for (const b of rest.order) {
    const kn = kb[KK_MAP[b]];
    if (kn) { kn.getWorldQuaternion(_q); W[b] = _q.clone().multiply(R0[b].clone().invert()).multiply(kdir[b] || _q2.identity()); }
    else W[b] = W[rest.parent[b]]?.clone() || new THREE.Quaternion();
  }
  for (const b of rest.order) {
    if (!KK_MAP[b]) continue;
    const pw = rest.parent[b] ? W[rest.parent[b]] : new THREE.Quaternion();
    loc[b] = pw.clone().invert().multiply(W[b]);
  }
  const hips = kb.hips.getWorldPosition(new THREE.Vector3()).sub(kk.P0).multiplyScalar(rest.hipRatio);
  return { loc, hips };
}

function retargetClip(clip, kk, vrm, rest, opts) {
  const ks = kk.scene;
  const mixer = new THREE.AnimationMixer(ks); mixer.clipAction(clip).play();
  let upMixer = null, upClip = null;
  if (opts.upper) { upClip = kk.clips.find(c => c.name === opts.upper); upMixer = new THREE.AnimationMixer(ks); upMixer.clipAction(upClip).play(); }
  const fps = 30;
  const t0 = opts.from ?? 0, t1 = Math.min(clip.duration, opts.to ?? clip.duration);
  const times = [], tracks = {}, hipsPos = [];
  const order = rest.order;
  for (const b of order) tracks[b] = [];
  const prevQ = {};
  const frames = Math.max(2, Math.round((t1 - t0) * fps) + 1);
  for (let f = 0; f < frames; f++) {
    const t = Math.min(t1 - 1e-4, t0 + f / fps); times.push((t - t0) / (opts.speed || 1));
    const base = sampleKayKit(kk, rest, mixer, t);
    let up = null;
    if (upMixer) { const ut = ((t - t0) * (opts.upperRate || 1)) % upClip.duration; up = sampleKayKit(kk, rest, upMixer, ut); }
    for (const b of order) {
      if (!base.loc[b]) continue;
      let loc = base.loc[b];
      if (up && UPPER.has(b)) loc = (b === 'spine' || b === 'chest') ? base.loc[b].clone().slerp(up.loc[b], opts.upperSpine ?? 0.7) : up.loc[b];
      if (prevQ[b] && prevQ[b].dot(loc) < 0) loc = loc.clone().set(-loc.x, -loc.y, -loc.z, -loc.w);
      prevQ[b] = loc; tracks[b].push(loc.x, loc.y, loc.z, loc.w);
    }
    hipsPos.push(base.hips.x, base.hips.y, base.hips.z);
  }
  if (upMixer) { upMixer.stopAllAction(); upMixer.uncacheRoot(ks); }
  mixer.stopAllAction(); mixer.uncacheRoot(ks);
  if (opts.inPlace) {
    const N = hipsPos.length / 3;
    const dx = (hipsPos[(N - 1) * 3] - hipsPos[0]), dz = (hipsPos[(N - 1) * 3 + 2] - hipsPos[2]);
    for (let i = 0; i < N; i++) { const a = i / (N - 1); hipsPos[i * 3] -= dx * a; hipsPos[i * 3 + 2] -= dz * a; }
    let mx = 0, mz = 0; for (let i = 0; i < N; i++) { mx += hipsPos[i * 3]; mz += hipsPos[i * 3 + 2]; }
    mx /= N; mz /= N; for (let i = 0; i < N; i++) { hipsPos[i * 3] -= mx; hipsPos[i * 3 + 2] -= mz; }
  }
  const out = [];
  for (const b of order) {
    if (!KK_MAP[b] || !tracks[b].length) continue;
    out.push(new THREE.QuaternionKeyframeTrack(rest.nodeName[b] + '.quaternion', times, tracks[b]));
  }
  const hp = []; for (let i = 0; i < hipsPos.length; i += 3) hp.push(rest.hips0.x + hipsPos[i], rest.hips0.y + hipsPos[i + 1], rest.hips0.z + hipsPos[i + 2]);
  out.push(new THREE.VectorKeyframeTrack(rest.nodeName.hips + '.position', times, hp));
  return new THREE.AnimationClip(opts.name, times[times.length - 1], out);
}

async function loadKayKit(url) {
  const g = await new GLTFLoader().loadAsync(url);
  const ks = g.scene; const bones = {};
  const saved = []; ks.traverse(o => saved.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
  ks.traverse(o => { const k = o.name.replace(/[.:_]/g, '').toLowerCase(); bones[k] = bones[k] || o; });
  const restore = () => { for (const [o, p, q, sc] of saved) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc); } ks.updateMatrixWorld(true); };
  return { scene: ks, bones, clips: g.animations, restore };
}

function prepareRest(vrm, kk) {
  const h = vrm.humanoid; const order = [], parent = {}, nodeName = {};
  const P = {
    hips: null, spine: 'hips', chest: 'spine', upperChest: 'chest', neck: 'upperChest', head: 'neck',
    leftShoulder: 'upperChest', leftUpperArm: 'leftShoulder', leftLowerArm: 'leftUpperArm', leftHand: 'leftLowerArm',
    rightShoulder: 'upperChest', rightUpperArm: 'rightShoulder', rightLowerArm: 'rightUpperArm', rightHand: 'rightLowerArm',
    leftUpperLeg: 'hips', leftLowerLeg: 'leftUpperLeg', leftFoot: 'leftLowerLeg', leftToes: 'leftFoot',
    rightUpperLeg: 'hips', rightLowerLeg: 'rightUpperLeg', rightFoot: 'rightLowerLeg', rightToes: 'rightFoot',
  };
  const has = b => !!h.getNormalizedBoneNode(b);
  for (const b of Object.keys(P)) {
    if (!has(b)) continue;
    let p = P[b]; while (p && !has(p)) p = P[p];
    order.push(b); parent[b] = p; nodeName[b] = h.getNormalizedBoneNode(b).name;
  }
  const { scene: ks, bones: kb } = kk; ks.updateMatrixWorld(true);
  const R0 = {}, kdir = {};
  for (const b of order) { const kn = kb[KK_MAP[b]]; if (kn) R0[b] = kn.getWorldQuaternion(new THREE.Quaternion()); }
  const P0 = kb.hips.getWorldPosition(new THREE.Vector3());
  vrm.scene.updateMatrixWorld(true);
  const wp = b => h.getNormalizedBoneNode(b).getWorldPosition(new THREE.Vector3());
  const kp = b => kb[KK_MAP[b]].getWorldPosition(new THREE.Vector3());
  for (const [b, c] of Object.entries(DIR_CHILD)) {
    if (!has(b) || !has(c)) continue;
    const dv = wp(c).sub(wp(b)).normalize(), dk = kp(c).sub(kp(b)).normalize();
    kdir[b] = new THREE.Quaternion().setFromUnitVectors(dv, dk);
  }
  for (const [b, src] of Object.entries(DIR_INHERIT)) if (kdir[src]) kdir[b] = kdir[src].clone();
  kk.R0 = R0; kk.P0 = P0; kk.kdir = kdir;
  return { order, parent, nodeName };
}

// ---------- IK ----------
// Two-bone IK on raw bones in world space (after vrm.update). Bends toward `pole` (world direction from the shoulder).
function solveArm(upper, lower, hand, target, pole) {
  const S = upper.getWorldPosition(new THREE.Vector3()), E = lower.getWorldPosition(new THREE.Vector3()), H = hand.getWorldPosition(new THREE.Vector3());
  const a = S.distanceTo(E), b = E.distanceTo(H);
  const toT = _v.copy(target).sub(S); let d = toT.length(); if (d < 1e-5) return;
  const dir = toT.divideScalar(d).clone(); d = Math.min(a + b - 1e-4, Math.max(Math.abs(a - b) + 1e-4, d));
  const pd = _v2.copy(pole).addScaledVector(dir, -pole.dot(dir)); if (pd.lengthSq() < 1e-8) pd.copy(E).sub(S).addScaledVector(dir, -E.clone().sub(S).dot(dir));
  pd.normalize();
  const cosA = (a * a + d * d - b * b) / (2 * a * d), sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const E2 = S.clone().addScaledVector(dir, a * cosA).addScaledVector(pd, a * sinA);
  rotateBoneWorld(upper, _v3.copy(E).sub(S).normalize(), E2.clone().sub(S).normalize());
  upper.updateMatrixWorld(true);
  const Ew = lower.getWorldPosition(new THREE.Vector3()), Hw = hand.getWorldPosition(new THREE.Vector3());
  const T2 = S.clone().addScaledVector(dir, d);
  rotateBoneWorld(lower, Hw.sub(Ew).normalize(), T2.sub(Ew).normalize());
  lower.updateMatrixWorld(true);
}
function rotateBoneWorld(bone, from, to) {
  const dq = _q.setFromUnitVectors(from, to);
  const wq = bone.getWorldQuaternion(_q2); const pq = bone.parent.getWorldQuaternion(_q3);
  bone.quaternion.copy(pq.invert().multiply(dq.multiply(wq)));
}
function setBoneWorldQuat(bone, wq) {
  const pq = bone.parent.getWorldQuaternion(_q3); bone.quaternion.copy(pq.invert().multiply(wq)); bone.updateMatrixWorld(true);
}
function basisQuat(y, xHint, out = new THREE.Quaternion()) { // local +Y = y, local +X ≈ xHint
  const Y = y.clone().normalize(); const X = xHint.clone().addScaledVector(Y, -xHint.dot(Y));
  if (X.lengthSq() < 1e-6) X.set(1, 0, 0).addScaledVector(Y, -Y.x); X.normalize();
  const Z = new THREE.Vector3().crossVectors(X, Y);
  return out.setFromRotationMatrix(_m.makeBasis(X, Y, Z));
}

// ---------- main ----------
export async function createHero({ scene, renderer, opts = {} } = {}) {
  const gltf = await loader().loadAsync(opts.vrmUrl || HERO_DIR + 'hero.vrm');
  const vrm = gltf.userData.vrm;
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse(o => { o.frustumCulled = false; if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });

  let hairMat = [], hairSrc = null; const hairCache = new Map();
  eachMToon(vrm.scene, m => { if (baseName(m) === 'hair') { hairMat.push(m); if (m.map) hairSrc = m.map; } });
  styleMaterials(vrm);

  const root = new THREE.Group(); root.name = 'hero';
  root.add(vrm.scene);
  const h = vrm.humanoid;
  vrm.scene.updateMatrixWorld(true);
  const hipsNorm = h.getNormalizedBoneNode('hips');

  // Equipment in the T-pose before the chibi scale, so it follows the body.
  const equip = await attachEquipment(vrm, opts);

  applyChibi(vrm);
  h.update(); vrm.scene.updateMatrixWorld(true);
  let lift = soleY(vrm); if (!isFinite(lift)) { console.warn('hero: sole not found'); lift = 0; }
  hipsNorm.position.y -= lift;
  h.update(); vrm.scene.updateMatrixWorld(true);

  // Rest data (root space, T-pose after the chibi scale) for the procedural layers.
  const raw = b => h.getRawBoneNode(b), norm = b => h.getNormalizedBoneNode(b);
  const restPos = b => raw(b).getWorldPosition(new THREE.Vector3());
  const R = {
    chest: restPos('chest'), hips: restPos('hips'), head: restPos('head'),
    shR: restPos('rightUpperArm'), shL: restPos('leftUpperArm'),
    handLq: raw('leftHand').getWorldQuaternion(new THREE.Quaternion()),
    handRq: raw('rightHand').getWorldQuaternion(new THREE.Quaternion()),
  };
  { // left palm centre relative to the hand joint, in normalized-rest axes (fingers +X, palm -Y)
    const hp = restPos('leftHand'), mp = norm('leftMiddleProximal') ? restPos('leftMiddleProximal') : hp.clone().add(new THREE.Vector3(0.07, 0, 0));
    const L = hp.distanceTo(mp); R.palmL = mp.sub(hp).multiplyScalar(0.62).add(new THREE.Vector3(0, -L * 0.32, 0));
  }

  // Retarget
  const kk = await loadKayKit(opts.animUrl || HERO_DIR + 'kaykit-knight-anims.glb');
  const rest = prepareRest(vrm, kk);
  rest.hips0 = hipsNorm.position.clone();
  rest.hipRatio = (hipsNorm.getWorldPosition(_v).y) / kk.P0.y;
  const clips = {};
  for (const [name, def] of Object.entries(CLIPS)) {
    const src = kk.clips.find(c => c.name === def.src);
    if (!src) { console.warn('hero: missing clip', def.src); continue; }
    clips[name] = retargetClip(src, kk, vrm, rest, { ...def, name });
  }

  // Sword: grip offset from the KayKit hand slot; the sword itself lives under root and is placed every frame.
  const sword = equip.sword;
  const grip = swordGrip(vrm, kk, rest);
  root.add(sword);
  setFists(vrm);

  // Armour + sword → one skinned mesh (bones = the part nodes and the sword node).
  const equipMesh = mergeEquipment(root, equip.parts, sword);

  // Animation state
  const mixer = new THREE.AnimationMixer(vrm.scene);
  const actions = {};
  for (const [name, clip] of Object.entries(clips)) {
    const a = mixer.clipAction(clip); actions[name] = a;
    if (!CLIPS[name].loop) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
  }
  let current = null, lastLoop = 'idle', timeScale = 1, stopT = 0, clock = 0;
  mixer.addEventListener('finished', e => {
    const name = Object.keys(actions).find(k => actions[k] === e.action);
    if (name && name !== 'death' && current === name) play(lastLoop, { loop: true, fade: 0.18 });
  });
  function play(name, { loop = false, fade = 0.12, timeScale: ts = 1 } = {}) {
    const a = actions[name]; if (!a) return 0;
    const isLoop = !!loop;
    if (name === 'hit') fade = Math.max(fade, 0.1); // never pop into the hit pose
    a.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, isLoop ? Infinity : 1);
    a.clampWhenFinished = !isLoop;
    if (isLoop) lastLoop = name;
    const prev = current ? actions[current] : null;
    if (prev === a && isLoop && a.isRunning()) { a.timeScale = ts; return a.getClip().duration / ts; }
    a.reset(); a.timeScale = ts; a.setEffectiveWeight(1); a.play();
    if (prev && prev !== a) prev.crossFadeTo(a, fade, false); else if (!prev) a.fadeIn(0);
    current = name; expressionFor(name);
    return a.getClip().duration / ts;
  }

  // Expressions: blink + mood per action.
  const em = vrm.expressionManager; let blinkT = 2, blinkPhase = 0, mood = null, moodT = 0;
  function expressionFor(name) {
    mood = { attack1: ['angry', 0.45], attack2: ['angry', 0.55], attack3: ['angry', 0.6], cast: ['angry', 0.6], hit: ['sad', 0.7], death: ['sad', 0.6], dodge: ['surprised', 0.25] }[name] || null;
    moodT = name === 'death' ? 1e9 : name === 'cast' ? 0.9 : 0.7;
  }
  function updateFace(dt) {
    if (!em) return;
    blinkT -= dt; if (blinkT <= 0 && blinkPhase === 0) { blinkPhase = 0.14; }
    let blink = 0;
    if (blinkPhase > 0) { blinkPhase -= dt; blink = Math.sin(Math.max(0, blinkPhase) / 0.14 * Math.PI); if (blinkPhase <= 0) { blinkPhase = 0; blinkT = 2 + Math.random() * 3; } }
    for (const k of ['angry', 'sad', 'surprised']) em.setValue(k, 0);
    if (mood && moodT > 0) { moodT -= dt; em.setValue(mood[0], mood[1] * Math.min(1, moodT / 0.2)); }
    if (current === 'death') blink = Math.min(1, (actions.death.time / actions.death.getClip().duration) * 1.6);
    em.setValue('blink', blink);
    em.setValue('relaxed', current === 'idle' ? 0.25 : 0);
  }

  // Hair
  const hairMeshes = {}; vrm.scene.traverse(o => { if (o.isMesh && /^hair/.test(o.name)) hairMeshes[o.name] = o; });
  const tail = hairMeshes['hair_tail'] || vrm.scene.getObjectByName('hair_tail');
  const hairStyles = tail ? 2 : 1;
  let hairColor = HAIR_COLORS[0];
  function setHairColor(hex) {
    hairColor = hex; if (!hairSrc) return;
    const t = recolorHair(hairSrc, hex, hairCache);
    for (const m of hairMat) {
      m.map = t; if (m.shadeMultiplyTexture) m.shadeMultiplyTexture = t; m.shadeColorFactor.set(0.6, 0.5, 0.68);
      m.parametricRimColorFactor.set(PAL.rim).multiplyScalar(0.45); m.parametricRimFresnelPowerFactor = RIM.power; m.parametricRimLiftFactor = RIM.lift; m.rimLightingMixFactor = RIM.mix; m.needsUpdate = true;
    }
  }
  function setHair(index) {
    const i = ((index % hairStyles) + hairStyles) % hairStyles;
    if (tail) tail.visible = i === 0; // 0 = ponytail (with its tie), 1 = short
    return i;
  }
  setHairColor(hairColor); setHair(0);
  // Ponytail: the stand-in springs are stiff with no gravity (reads as a stick); let it hang and sway.
  if (vrm.springBoneManager) for (const j of vrm.springBoneManager.joints) {
    const m = /hair_tail_(\d)/.exec(j.bone.name); if (!m) continue; const k = +m[1];
    j.settings.stiffness = [1.4, 1.1, 0.9, 0.7, 0.55, 0.45][k - 1] ?? 0.45; j.settings.gravityPower = 0.9; j.settings.dragForce = 0.42;
  }

  // Rigid tabard follows the forward thigh so the legs do not cut through it.
  const tabard = equip.parts.find(p => p.name === 'armor_tabard');
  const tabQ0 = tabard ? tabard.quaternion.clone() : null; let tabAng = 0;
  const tabAxis = tabard ? new THREE.Vector3(1, 0, 0).applyQuaternion(tabard.userData.parentRestWorldInv) : null;
  function followTabard() {
    if (!tabard) return;
    let a = 0;
    for (const b of ['leftUpperLeg', 'rightUpperLeg']) {
      const n = norm(b); _v.set(0, -1, 0).applyQuaternion(n.quaternion);
      a = Math.max(a, Math.atan2(_v.z, -_v.y));
    }
    const target = Math.min(1.3, a * 0.95 + 0.04);
    tabAng += (target - tabAng) * 0.6;
    tabard.quaternion.setFromAxisAngle(tabAxis, -tabAng).multiply(tabQ0);
  }

  // ---------- procedural layers ----------
  // Sword poses in body space: { at: 'chest' | 'root', p: right-hand grip point (root space at rest), d: blade direction, e: edge hint }.
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const shR = R.shR, chestY = R.chest.y, hipsY = R.hips.y;
  const POSE = {
    // low guard: hands at the right hip, blade forward-down and out to the right (clear of the face from every side)
    guard: { at: 'chest', p: V(-0.10, hipsY + 0.07, 0.16), d: V(-0.45, -0.3, 0.84), e: V(0.5, 1, 0) },
    // run: greatsword carried on the right shoulder, blade up and back
    carry: { at: 'chest', p: V(-0.06, shR.y - 0.12, 0.17), d: V(-0.32, 0.42, -0.85), e: V(0, 1, 0.2) },
    // cast keys (root space so the planted blade does not slide)
    raise: { at: 'root', p: V(-0.04, R.head.y + 0.06, 0.06), d: V(-0.05, 0.62, -0.78), e: V(0, 0, 1) },
    plant: { at: 'root', p: V(-0.02, hipsY - 0.02, 0.36), d: V(0.0, -0.97, 0.24), e: V(0, 0, 1) },
  };
  for (const k in POSE) POSE[k].d.normalize();
  const chestN = norm('chest');
  function poseWorld(P, out) { // → { p: world grip point, q: world sword rotation }
    let p = P.p.clone(), d = P.d.clone(), e = P.e.clone();
    if (P.at === 'chest') {
      const cq = chestN.getWorldQuaternion(_q).premultiply(_q2.copy(root.quaternion).invert());
      const cp = root.worldToLocal(chestN.getWorldPosition(_v));
      p.sub(R.chest).applyQuaternion(cq).add(cp); d.applyQuaternion(cq); e.applyQuaternion(cq);
    }
    root.localToWorld(p); d.applyQuaternion(root.quaternion); e.applyQuaternion(root.quaternion);
    out.p.copy(p); basisQuat(d, e, out.q); return out;
  }
  function blendPose(A, B, k, out) { out.p.copy(A.p).lerp(B.p, k); out.q.copy(A.q).slerp(B.q, k); return out; }
  const tmpA = { p: new THREE.Vector3(), q: new THREE.Quaternion() }, tmpB = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  const castPose = (t, out) => { // raise 0 → 0.13, plant at 0.22, hold, recover from 0.62
    const g = poseWorld(POSE.guard, { p: new THREE.Vector3(), q: new THREE.Quaternion() });
    const r = poseWorld(POSE.raise, tmpA), pl = poseWorld(POSE.plant, tmpB);
    if (t < 0.13) return blendPose(g, r, smooth(t / 0.13), out);
    if (t < CAST_PLANT) { const k = (t - 0.13) / (CAST_PLANT - 0.13); return blendPose(r, pl, k * k, out); }
    if (t < 0.62) return blendPose(pl, pl, 0, out);
    return blendPose(pl, g, smooth((t - 0.62) / 0.28), out);
  };
  // Per action: weight of the authored sword pose (1 = authored, 0 = follows the animated right hand).
  function authoredFor(name, t, dur, out) {
    if (name === 'idle' || name === 'walk') return poseWorld(POSE.guard, out), 1;
    if (name === 'run') return poseWorld(POSE.carry, out), 1;
    if (name === 'cast') return castPose(t, out), 1;
    if (/^attack/.test(name)) { const u = t / dur; return poseWorld(POSE.guard, out), Math.max(1 - smooth(u / 0.12), ramp(u, 0.62, 0.98)); }
    if (name === 'dodge') return poseWorld(POSE.guard, out), 1 - Math.sin(Math.min(1, t / dur) * Math.PI) * 0.8;
    return out, 0;
  }

  // Additive body layers on normalized bones (after the mixer, before vrm.update).
  const spine = norm('spine'), chest = chestN, neck = norm('neck'), hipsB = hipsNorm;
  const shL = norm('leftShoulder'), shRb = norm('rightShoulder');
  const legs = ['leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot'].map(norm);
  const layered = [spine, chest, neck, hipsB, shL, shRb, ...legs].filter(Boolean);
  const baseQ = layered.map(n => n.quaternion.clone()), baseP = layered.map(n => n.position.clone());
  const addRot = (n, x, y, z) => { if (!n || (!x && !y && !z)) return; n.quaternion.multiply(_q.setFromEuler(new THREE.Euler(x, y, z, 'YXZ'))); };
  // wind-up (negative) → whip through the hit (40 %) → follow-through, per attack: [yaw, pitch] amplitude
  const SWING = { attack1: [0.42, 0.06], attack2: [0.12, 0.3], attack3: [0.35, 0.04] };
  function swingCurve(u) { // −1 wind-up at 0.25, +1 at 0.5, back to 0 at 1
    if (u < 0.25) return -smooth(u / 0.25);
    if (u < 0.5) return -1 + 2 * smooth((u - 0.25) / 0.25);
    return 1 - smooth((u - 0.5) / 0.5);
  }
  function bodyLayers(dt) {
    const w = n => (actions[n].isScheduled() ? actions[n].getEffectiveWeight() : 0);
    // idle breathing and weight shift
    const wi = w('idle') + w('walk') * 0.5;
    if (wi > 0.001) {
      const br = Math.sin(clock * 2 * Math.PI / 3.1), sway = Math.sin(clock * 2 * Math.PI / 4.4);
      addRot(chest, -0.035 * br * wi, 0, 0); addRot(spine, 0.012 * br * wi, 0, 0.012 * sway * wi);
      addRot(shL, 0, 0, 0.045 * br * wi); addRot(shRb, 0, 0, -0.045 * br * wi);
      hipsB.position.x += 0.012 * sway * wi; hipsB.position.y += 0.004 * br * wi;
      addRot(hipsB, 0, 0, -0.02 * sway * wi); addRot(neck, 0.02 * br * wi, 0, 0.015 * sway * wi);
    }
    // attack arcs
    for (const n of ['attack1', 'attack2', 'attack3']) {
      const wa = w(n); if (wa < 0.001) continue;
      const a = actions[n]; const u = a.time / a.getClip().duration; const s = swingCurve(u) * wa; const [yaw, pitch] = SWING[n];
      addRot(spine, pitch * 0.4 * s, -yaw * 0.45 * s, 0); addRot(chest, pitch * 0.6 * s, -yaw * 0.55 * s, 0);
      if (u < 0.3) hipsB.position.y -= 0.025 * smooth(u / 0.25) * wa; else hipsB.position.y -= 0.025 * (1 - smooth((u - 0.3) / 0.4)) * wa;
    }
    // cast: rise on the raise, deep crouch on the plant
    const wc = w('cast');
    if (wc > 0.001) {
      const t = actions.cast.time;
      const up = t < 0.13 ? smooth(t / 0.13) : t < CAST_PLANT ? 1 - smooth((t - 0.13) / (CAST_PLANT - 0.13)) : 0;
      const dn = t < 0.13 ? 0 : t < CAST_PLANT ? ((t - 0.13) / (CAST_PLANT - 0.13)) ** 2 : t < 0.62 ? 1 : 1 - smooth((t - 0.62) / 0.3);
      addRot(spine, (-0.12 * up + 0.32 * dn) * wc, 0, 0); addRot(chest, (-0.1 * up + 0.22 * dn) * wc, 0, 0);
      addRot(neck, -0.25 * dn * wc, 0, 0);
      hipsB.position.y += (0.02 * up - 0.14 * dn) * wc;
      const k = dn * wc;
      addRot(legs[0], -0.75 * k, 0, 0); addRot(legs[1], -0.55 * k, 0, 0);
      addRot(legs[2], 1.2 * k, 0, 0); addRot(legs[3], 0.95 * k, 0, 0);
      addRot(legs[4], -0.45 * k, 0, 0); addRot(legs[5], -0.4 * k, 0, 0);
    }
  }

  // Sword placement and arm IK (raw bones, after vrm.update).
  const upR = raw('rightUpperArm'), loR = raw('rightLowerArm'), haR = raw('rightHand');
  const upL = raw('leftUpperArm'), loL = raw('leftLowerArm'), haL = raw('leftHand');
  const gripLLocal = sword.userData.gripL; const dbg = { errL: 0 };
  const swHand = { p: new THREE.Vector3(), q: new THREE.Quaternion() }, swAuth = { p: new THREE.Vector3(), q: new THREE.Quaternion() }, swOut = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  const acc = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  function handSword(out) { // sword transform implied by the animated right hand
    haR.updateWorldMatrix(true, false);
    out.p.copy(grip.o); haR.localToWorld(out.p);
    haR.getWorldQuaternion(out.q).multiply(grip.r); return out;
  }
  function placeSword() {
    handSword(swHand);
    // weighted authored pose over the playing actions
    let wsum = 0, wauth = 0; acc.p.set(0, 0, 0); let first = true;
    for (const [n, a] of Object.entries(actions)) {
      if (!a.isScheduled()) continue; const w = a.getEffectiveWeight(); if (w < 1e-3) continue;
      const k = authoredFor(n, a.time, a.getClip().duration, swAuth); wsum += w;
      if (k > 0) {
        wauth += w * k; acc.p.addScaledVector(swAuth.p, w * k);
        if (first) { acc.q.copy(swAuth.q); first = false; } else acc.q.slerp(swAuth.q, (w * k) / wauth);
      }
    }
    const kAuth = wsum > 0 ? wauth / wsum : 0;
    if (wauth > 0) acc.p.divideScalar(wauth);
    if (kAuth > 0.001) { swOut.p.copy(swHand.p).lerp(acc.p, kAuth); swOut.q.copy(swHand.q).slerp(acc.q, kAuth); }
    else { swOut.p.copy(swHand.p); swOut.q.copy(swHand.q); }
    // keep the lower grip in reach of the left arm: slide the sword (and the right hand with it) toward the left shoulder
    const wl = 1 - (actions.death.isScheduled() ? actions.death.getEffectiveWeight() * smooth(actions.death.time / 0.35) : 0);
    const SL = upL.getWorldPosition(new THREE.Vector3()), EL = loL.getWorldPosition(new THREE.Vector3()), HL = haL.getWorldPosition(new THREE.Vector3());
    const reach = (SL.distanceTo(EL) + EL.distanceTo(HL)) * 0.97 + R.palmL.length() * 0.7;
    const gT = gripLLocal.clone().applyQuaternion(swOut.q).add(swOut.p); const toG = gT.sub(SL); const dG = toG.length();
    const shift = Math.min(0.25, Math.max(0, dG - reach)) * wl;
    if (shift > 0) swOut.p.addScaledVector(toG.divideScalar(dG), -shift);
    // sword under root
    sword.position.copy(swOut.p); root.worldToLocal(sword.position);
    sword.quaternion.copy(root.getWorldQuaternion(_q).invert().multiply(swOut.q));
    sword.updateMatrixWorld(true);
    // right arm → grip (only where the pose is authored)
    if (kAuth > 0.001 || shift > 0.0005) {
      const hq = swOut.q.clone().multiply(grip.rInv);
      const s = haR.getWorldScale(_v3).x;
      const hp = swOut.p.clone().sub(grip.o.clone().multiplyScalar(s).applyQuaternion(hq));
      // bend plane: the animated elbow where the clip drives the arm, an elbow-down hint where the pose is authored
      const cur = loR.getWorldPosition(new THREE.Vector3()).sub(upR.getWorldPosition(new THREE.Vector3())).normalize();
      const pole = new THREE.Vector3(-0.5, -1, -0.35).applyQuaternion(root.quaternion).normalize().multiplyScalar(kAuth).addScaledVector(cur, 1 - kAuth);
      solveArm(upR, loR, haR, hp, pole); setBoneWorldQuat(haR, hq);
    }
    // left hand on the lower grip
    if (wl > 0.01) {
      const target = sword.localToWorld(gripLLocal.clone());
      const A = _v.set(0, 1, 0).applyQuaternion(swOut.q).clone();
      for (let it = 0; it < 2; it++) {
        const F = target.clone().sub(loL.getWorldPosition(new THREE.Vector3()));
        // normalized-rest frame of the fist: fingers (+X) across the grip toward the palm side, thumb (+Z) to the blade
        const X = F.clone().addScaledVector(A, -F.dot(A)).normalize(); const Z = A.clone(); const Y = new THREE.Vector3().crossVectors(Z, X);
        const worldQ = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(X, Y, Z)); // rest (root axes) → world
        const palm = R.palmL.clone().applyQuaternion(worldQ);
        const hp = target.clone().sub(palm);
        const cur = loL.getWorldPosition(new THREE.Vector3()).sub(upL.getWorldPosition(new THREE.Vector3())).normalize();
        const pole = new THREE.Vector3(0.5, -1, -0.35).applyQuaternion(root.quaternion).normalize().multiplyScalar(0.5 + 0.5 * kAuth).addScaledVector(cur, 0.5 - 0.5 * kAuth);
        if (wl < 1) hp.lerp(haL.getWorldPosition(new THREE.Vector3()), 1 - wl);
        solveArm(upL, loL, haL, hp, pole);
        if (it === 1) dbg.errL = haL.getWorldPosition(new THREE.Vector3()).distanceTo(hp);
        if (it === 1) setBoneWorldQuat(haL, worldQ.multiply(R.handLq).slerp(haL.getWorldQuaternion(new THREE.Quaternion()), 1 - wl));
      }
    }
  }

  // Weapon points
  const tipLocal = sword.userData.tip, baseLocal = sword.userData.base;
  function weaponTipWorld(out = new THREE.Vector3()) { sword.updateWorldMatrix(true, false); return sword.localToWorld(out.copy(tipLocal)); }
  function weaponBaseWorld(out = new THREE.Vector3()) { sword.updateWorldMatrix(true, false); return sword.localToWorld(out.copy(baseLocal)); }

  function update(dtReal) {
    if (stopT > 0) { stopT -= dtReal; if (stopT <= 0) timeScale = 1; }
    const dt = dtReal * timeScale; clock += dt;
    // The mixer only writes a property when its value changes, so put the clip pose back before it runs
    // (the additive layers below would otherwise accumulate on static tracks).
    for (let i = 0; i < layered.length; i++) { layered[i].quaternion.copy(baseQ[i]); layered[i].position.copy(baseP[i]); }
    mixer.update(dt);
    for (let i = 0; i < layered.length; i++) { baseQ[i].copy(layered[i].quaternion); baseP[i].copy(layered[i].position); }
    if (!opts.noLayers) bodyLayers(dt);
    updateFace(dt); followTabard();
    vrm.update(dt);
    root.updateMatrixWorld(true);
    if (!opts.noIK) placeSword();
  }

  play('idle', { loop: true, fade: 0 });
  for (let i = 0; i < 30; i++) update(1 / 60);

  root.updateMatrixWorld(true);
  const box = new THREE.Box3(); vrm.scene.traverse(o => { if (o.isMesh && o !== equipMesh) box.expandByObject(o, true); });
  const height = +(box.max.y).toFixed(3);

  if (scene) scene.add(root);

  return {
    root, vrm, sword, clips, actions, mixer, equipMesh, dbg,
    names: NAMES.slice(),
    height,
    hairStyles,
    update,
    play, weaponTipWorld, weaponBaseWorld, setHair, setHairColor,
    setTimeScale(s) { timeScale = Math.max(0, s); stopT = 0; },
    hitStop(sec = 0.05, s = 0.04) { timeScale = s; stopT = sec; },
    get current() { return current; },
    stats: () => heroStats(root),
  };
}

// ---------- equipment ----------
// Each armour node is authored in the world-aligned rest frame of its bone with the origin at the joint
// (equip/README.md); it is placed at the joint in T-pose world space and re-parented with attach().
const ARMOR_BONES = {
  armor_chest: 'chest', armor_tabard: 'hips', armor_belt: 'hips',
  armor_pauldron_L: 'leftUpperArm', armor_pauldron_R: 'rightUpperArm',
  armor_gauntlet_L: 'leftLowerArm', armor_gauntlet_R: 'rightLowerArm',
  armor_greave_L: 'leftLowerLeg', armor_greave_R: 'rightLowerLeg',
};
async function attachEquipment(vrm, opts) {
  const out = { sword: null, parts: [] };
  const gl = new GLTFLoader();
  const [armor, sw] = await Promise.all([
    opts.noEquip ? null : gl.loadAsync(EQUIP_DIR + 'armor.glb').catch(() => null),
    gl.loadAsync(EQUIP_DIR + 'sword.glb'),
  ]);
  const h = vrm.humanoid; vrm.scene.updateMatrixWorld(true);
  const skip = new Set(String(opts.skipArmor || '').split(',').filter(Boolean));
  if (armor) for (const [name, bone] of Object.entries(ARMOR_BONES)) {
    const node = armor.scene.getObjectByName(name);
    if (!node || skip.has(name)) continue;
    const rawB = h.getRawBoneNode(bone); if (!rawB) continue;
    const wp = h.getNormalizedBoneNode(bone).getWorldPosition(new THREE.Vector3());
    node.removeFromParent(); node.position.copy(wp); node.quaternion.identity(); node.scale.set(1, 1, 1);
    node.updateMatrixWorld(true); rawB.attach(node);
    node.userData.parentRestWorldInv = rawB.getWorldQuaternion(new THREE.Quaternion()).invert();
    out.parts.push(node);
  }
  const node = sw.scene.getObjectByName('sword');
  const sword = new THREE.Object3D(); sword.name = 'sword';
  node.removeFromParent(); node.position.set(0, 0, 0); node.quaternion.identity(); node.scale.setScalar(1); sword.add(node);
  const pt = (n, d) => { const o = node.getObjectByName(n); return o ? o.position.clone() : d; };
  sword.userData.tip = pt('tip', new THREE.Vector3(0, 1.03, 0));
  sword.userData.base = pt('blade_base', new THREE.Vector3(0, 0.14, 0));
  sword.userData.gripL = pt('grip_L', new THREE.Vector3(0, -0.13, 0));
  out.sword = sword;
  return out;
}

// One MToon material (+ outline) for all equipment, on the shared atlas.
function equipMaterial(src) {
  const m = new MToonMaterial({
    map: src.map || null, color: new THREE.Color(1, 1, 1),
    shadeColorFactor: new THREE.Color(PAL.shade).lerp(new THREE.Color(1, 1, 1), 0.38),
    shadeMultiplyTexture: src.map || null,
    emissive: new THREE.Color(1, 1, 1), emissiveMap: src.emissiveMap || null, emissiveIntensity: 2.4,
    shadingToonyFactor: 0.82, shadingShiftFactor: -0.05,
    parametricRimColorFactor: new THREE.Color(RIM.color).multiplyScalar(0.8), parametricRimFresnelPowerFactor: RIM.power, parametricRimLiftFactor: RIM.lift,
    rimLightingMixFactor: RIM.mix,
    outlineWidthMode: MToonMaterialOutlineWidthMode.ScreenCoordinates, outlineWidthFactor: 0.0062,
    outlineColorFactor: new THREE.Color(PAL.outline), outlineLightingMixFactor: 0.35,
  });
  m.name = 'equip'; m.vertexColors = true;
  const ol = m.clone(); ol.name = 'equip (Outline)'; ol.isOutline = true; ol.side = THREE.BackSide;
  return [m, ol];
}

// Bake every equipment mesh into one SkinnedMesh; each part node (and the sword node) becomes a bone.
function mergeEquipment(root, parts, sword) {
  root.updateMatrixWorld(true);
  const bones = [...parts, sword]; const pieces = []; let srcMat = null;
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  bones.forEach((b, bi) => b.traverse(o => {
    if (!o.isMesh) return;
    srcMat = srcMat || o.material;
    const g = o.geometry; const M = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld); const N = new THREE.Matrix3().getNormalMatrix(M);
    const n = g.attributes.position.count; const idx = g.index ? Array.from(g.index.array) : [...Array(n).keys()];
    const P = new Float32Array(n * 3), Nn = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(M); P.set([_v.x, _v.y, _v.z], i * 3);
      _v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(N).normalize(); Nn.set([_v.x, _v.y, _v.z], i * 3);
      if (g.attributes.uv) U.set([g.attributes.uv.getX(i), g.attributes.uv.getY(i)], i * 2);
      const c = g.attributes.color; C.set(c ? [c.getX(i), c.getY(i), c.getZ(i), 1] : [1, 1, 1, 1], i * 4);
    }
    pieces.push({ P, Nn, U, C, idx, bi, n });
    o.visible = false;
  }));
  const tot = pieces.reduce((s, p) => s + p.n, 0);
  const P = new Float32Array(tot * 3), Nn = new Float32Array(tot * 3), U = new Float32Array(tot * 2), C = new Float32Array(tot * 4), SI = new Uint16Array(tot * 4), SW = new Float32Array(tot * 4); const I = [];
  let o = 0;
  for (const p of pieces) {
    P.set(p.P, o * 3); Nn.set(p.Nn, o * 3); U.set(p.U, o * 2); C.set(p.C, o * 4);
    for (let i = 0; i < p.n; i++) { SI[(o + i) * 4] = p.bi; SW[(o + i) * 4] = 1; }
    for (const i of p.idx) I.push(i + o); o += p.n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(C, 4));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(SI, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(SW, 4));
  g.setIndex(I); g.addGroup(0, I.length, 0); g.addGroup(0, I.length, 1);
  const mesh = new THREE.SkinnedMesh(g, equipMaterial(srcMat || {}));
  mesh.name = 'equipment'; mesh.frustumCulled = false; mesh.castShadow = true;
  root.add(mesh); root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones), mesh.matrixWorld);
  return mesh;
}

// Sword grip from the KayKit rig: the sword keeps the KayKit hand-slot pose relative to the hand, corrected by the
// hand's rest-direction rotation (so the retargeted swings stay on target). Returned in hand-local units.
function swordGrip(vrm, kk, rest) {
  const h = vrm.humanoid; const hand = h.getRawBoneNode('rightHand');
  const kb = kk.bones; kk.restore();
  const kHand = kb.handr, kSlot = kb['2hsword'] || kb.handslotr;
  const Ci = (kk.kdir.rightHand || new THREE.Quaternion()).clone().invert();
  const sRot = kSlot.getWorldQuaternion(new THREE.Quaternion());
  const off = kSlot.getWorldPosition(new THREE.Vector3()).sub(kHand.getWorldPosition(new THREE.Vector3()));
  const kFore = kb.wristr.getWorldPosition(new THREE.Vector3()).distanceTo(kb.lowerarmr.getWorldPosition(new THREE.Vector3()));
  vrm.scene.updateMatrixWorld(true);
  const vFore = hand.getWorldPosition(new THREE.Vector3()).distanceTo(h.getRawBoneNode('rightLowerArm').getWorldPosition(new THREE.Vector3()));
  const wRot = Ci.clone().multiply(sRot);
  const wPos = hand.getWorldPosition(new THREE.Vector3()).add(off.applyQuaternion(Ci).multiplyScalar(vFore / kFore * GRIP_K));
  const o = hand.worldToLocal(wPos.clone());
  const r = hand.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wRot);
  return { o, r, rInv: r.clone().invert() };
}
const GRIP_K = 0.75;

function setFists(vrm) {
  // Both hands closed round the grip.
  const h = vrm.humanoid; const set = (b, x, y, z) => { const n = h.getNormalizedBoneNode(b); if (n) n.rotation.set(x, y, z); };
  for (const f of ['Index', 'Middle', 'Ring', 'Little']) {
    for (const s of ['Proximal', 'Intermediate', 'Distal']) { set('right' + f + s, 0, 0, 1.3); set('left' + f + s, 0, 0, -1.3); }
  }
  set('rightThumbMetacarpal', 0, -0.5, 0.3); set('rightThumbProximal', 0, -0.6, 0); set('rightThumbDistal', 0, -0.5, 0);
  set('leftThumbMetacarpal', 0, 0.5, -0.3); set('leftThumbProximal', 0, 0.6, 0); set('leftThumbDistal', 0, 0.5, 0);
}

export function heroStats(root) {
  let tris = 0, draws = 0; const mats = new Set(), texs = new Set();
  root.traverse(o => {
    if (!o.isMesh || !o.visible) return;
    let p = o.parent, vis = true; while (p) { if (!p.visible) vis = false; p = p.parent; } if (!vis) return;
    const g = o.geometry; const idx = g.index ? g.index.count : g.attributes.position.count;
    const ms = [].concat(o.material);
    if (Array.isArray(o.material) && g.groups.length) {
      for (const gr of g.groups) { const m = ms[gr.materialIndex]; if (!m || !m.visible) continue; draws++; if (!/Outline/.test(m.name)) tris += gr.count / 3; mats.add(m); }
    } else { draws++; tris += idx / 3; mats.add(o.material); }
  });
  for (const m of mats) for (const k of ['map', 'shadeMultiplyTexture', 'normalMap', 'emissiveMap', 'rimMultiplyTexture', 'shadingShiftTexture', 'outlineWidthMultiplyTexture', 'matcapTexture', 'uvAnimationMaskTexture']) if (m[k]) texs.add(m[k].source?.uuid || m[k].uuid);
  const nonOutline = [...mats].filter(m => !/Outline/.test(m.name)).length;
  return { triangles: Math.round(tris), drawCalls: draws, materials: nonOutline, materialsWithOutline: mats.size, textures: texs.size };
}
