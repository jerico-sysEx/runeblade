// Puffcap: Meadow monster. Base mesh and rig: Quaternius "Mushnub" (CC0), see CREDITS.md.
// puffcap.glb = Mushnub rebuilt in Blender (poc/monster-src/build_puffcap.py): subdivided + smoothed, chubbier body, bigger cap,
// clean eyes, sprout. H3: bell cap with a scalloped, curled rim (Blender), crimson cap with gold rune glyphs, glowing spore freckles,
// spawn pop (squash and stretch) with one billboard dust and spore burst. Look: anime toon (coloured shade ramp, rim, warm outline), painted face, gills, hit flash, blink.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const URL_GLB = new URL('./assets/monster/puffcap.glb', import.meta.url).href;
const HEIGHT = 1.02;          // metres, whole monster incl. sprout (the hero is 1.28 m)
const WINDUP = 0.5;           // s of telegraph before the bite
const PALETTE = {
  cap: '#d4343f', capShade: '#6e2046', spot: '#f0b95a',
  body: '#f6e3bd', bodyShade: '#a8786e',
  outline: '#3a1e1c', rim: '#ffd9a0',
};

function rampTexture(shadeHex) {
  // 3-tone toon ramp: coloured shade (warm violet) -> mid -> light.
  const s = new THREE.Color(shadeHex), w = new THREE.Color(1, 1, 1), d = new Uint8Array(16);
  [s, s.clone().lerp(w, 0.55), w, w].forEach((c, i) => { d[i * 4] = c.r * 255; d[i * 4 + 1] = c.g * 255; d[i * 4 + 2] = c.b * 255; d[i * 4 + 3] = 255; });
  const t = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

const GLSL_COMMON = `
varying vec3 vLoc; varying vec3 vNrm; varying float vKind;
uniform vec3 uUp; uniform vec3 uFront; uniform vec3 uSide; uniform vec3 uRim; uniform vec3 uSpot;
uniform vec3 uCapC; uniform float uCapR; uniform vec2 uCapH; uniform vec3 uEL; uniform vec3 uER; uniform float uEr;
uniform float uFlash; uniform float uBlink; uniform float uTime;
float gGlow = 0.0;
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float h31(vec3 p){ p = fract(p*0.3183099+.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }`;

const CAP_FRAG = `
if (vKind > 1.5) {                                   // sprout
  float t = clamp((dot(vLoc, uUp) - (uCapH.y - 0.0)) / (0.0075 * 1.0), 0.0, 1.0);
  diffuseColor.rgb = mix(vec3(0.20,0.55,0.20), vec3(0.62,0.88,0.34), t);
} else {
  float hv = clamp((dot(vLoc, uUp) - uCapH.x) / (uCapH.y - uCapH.x), 0.0, 1.0);
  float ndu = dot(normalize(vNrm), uUp);
  // gradient: deeper at the crown flank, lighter warm lip at the rim
  vec3 c = diffuseColor.rgb;
  c = mix(c * vec3(1.06, 0.80, 0.82), c * vec3(1.0, 1.16, 1.02), smoothstep(0.1, 1.0, hv));
  c = mix(c, vec3(1.0, 0.66, 0.42), (1.0 - smoothstep(0.0, 0.2, hv)) * 0.5 * step(-0.2, ndu));
  // rune glyphs (6-fold, to match the scalloped rim): a stem with two arms and a dot, a dotted rim band and a crown ring, in gold with a soft pulse
  vec3 rl = vLoc - uCapC; rl -= uUp * dot(rl, uUp);
  float an = atan(dot(rl, uFront), dot(rl, uSide));
  float sec = (an + 3.14159265) / 1.0471976;                       // 6 sectors
  vec2 gp = vec2((fract(sec) - 0.5) * 0.78, hv);
  float tk = 0.032;
  float rn = 1.0 - smoothstep(tk * 0.7, tk, sdSeg(gp, vec2(0.0, 0.40), vec2(0.0, 0.80)));
  rn = max(rn, 1.0 - smoothstep(tk * 0.7, tk, sdSeg(gp, vec2(0.0, 0.64), vec2(-0.13, 0.80))));
  rn = max(rn, 1.0 - smoothstep(tk * 0.7, tk, sdSeg(gp, vec2(0.0, 0.64), vec2(0.13, 0.80))));
  rn = max(rn, 1.0 - smoothstep(0.026, 0.036, length(gp - vec2(0.0, 0.30))));
  vec2 rp = vec2((fract(sec * 2.0 + 0.5) - 0.5) * 0.39, hv - 0.10);
  rn = max(rn, 1.0 - smoothstep(0.016, 0.024, length(rp)));
  rn = max(rn, 1.0 - smoothstep(0.008, 0.016, abs(hv - 0.90)) );
  rn *= smoothstep(0.02, 0.2, ndu) * step(0.06, hv);
  c = mix(c, uSpot, rn);
  gGlow += rn * (0.55 + 0.25 * sin(uTime * 2.4 + an * 3.0));
  // underside: cream gills, radial darker lines
  vec3 rel = vLoc - uCapC; rel -= uUp * dot(rel, uUp);
  float ang = atan(dot(rel, uFront), dot(rel, uSide));
  float line = smoothstep(0.35, 0.8, abs(sin(ang * 26.0)));
  vec3 gill = mix(vec3(0.97,0.86,0.66), vec3(0.62,0.40,0.32), line * smoothstep(0.1, 0.55, length(rel) / uCapR));
  c = mix(c, gill, smoothstep(-0.3, -0.55, ndu));
  diffuseColor.rgb = c;
}`;

const BODY_FRAG = `
vec3 P = vLoc;
if (vKind > 0.5) {
  // painted eye: sclera, amber iris, pupil, glossy highlights, blink
  vec3 ec = dot(P - 0.5*(uEL+uER), uSide) > 0.0 ? uER : uEL;
  vec3 d = P - ec; float R = uEr;
  vec2 ee = vec2(dot(d, uSide), dot(d, uUp)) / R;
  float front = smoothstep(0.15, 0.5, dot(d, uFront) / R);
  float r = length(vec2(ee.x, (ee.y + 0.04) * 0.86));
  vec3 iris = mix(vec3(0.42,0.17,0.10), vec3(0.98,0.58,0.20), smoothstep(-0.7, 0.55, -ee.y));
  iris = mix(iris, vec3(0.30,0.10,0.08), smoothstep(0.52, 0.72, r));
  float irisM = 1.0 - smoothstep(0.68, 0.74, r);
  float pup = 1.0 - smoothstep(0.27, 0.31, length(vec2(ee.x*1.05, (ee.y+0.04)*0.9 + 0.02)));
  vec3 ecol = mix(vec3(1.0,0.97,0.93), iris, irisM * front);
  ecol = mix(ecol, vec3(0.07,0.03,0.05), pup * front);
  float hl1 = 1.0 - smoothstep(0.13, 0.16, length(ee - vec2(-0.22, 0.28)));
  float hl2 = 1.0 - smoothstep(0.06, 0.08, length(ee - vec2(0.2, -0.22)));
  ecol = mix(ecol, vec3(1.0), max(hl1, hl2*0.9) * front);
  ecol = mix(ecol, vec3(0.22,0.09,0.09), smoothstep(0.8, 0.92, ee.y + 0.04) * front * 0.85);   // upper lid line
  float lidY = 1.1 - 2.4 * uBlink;                                                                // blink: lid sweeps down
  vec3 lidC = vec3(0.92,0.78,0.58);
  float inLid = step(lidY, ee.y) * step(0.001, uBlink);
  ecol = mix(ecol, mix(lidC, vec3(0.38,0.14,0.14), 1.0 - smoothstep(0.0, 0.14, ee.y - lidY)), inLid);
  diffuseColor.rgb = ecol;
} else {
  vec3 mid = 0.5 * (uEL + uER); float R = uEr;
  vec3 dm = P - mid;
  float sx = dot(dm, uSide) / R, sy = dot(dm, uUp) / R, fz = dot(dm, uFront) / R;
  float front = step(-0.35, fz);
  vec2 m = vec2(sx, sy + 1.9);
  float smile = (1.0 - smoothstep(0.05, 0.1, abs(m.y - 0.34 * m.x * m.x + 0.1))) * (1.0 - smoothstep(0.4, 0.5, abs(m.x)));
  vec3 c = diffuseColor.rgb;
  c *= mix(0.86, 1.0, smoothstep(-6.5, -2.0, sy));                                   // base slightly darker (dirt)
  c = mix(c, vec3(0.36,0.12,0.12), smile * front);
  vec2 bl = vec2(abs(sx) - 1.65, sy + 1.2);
  c = mix(c, vec3(1.0,0.52,0.50), (1.0 - smoothstep(0.25, 0.62, length(bl * vec2(1.0, 1.7)))) * front * 0.55);
  // glowing spore freckles: sparse gold dots on the body and, in a tighter group, on each cheek
  vec3 fq = (P - mid) / R * 0.62; vec3 fi = floor(fq), ff = fract(fq); float frk = 0.0;
  for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) for (int z=-1;z<=1;z++) {
    vec3 o = vec3(float(x),float(y),float(z)); vec3 cc = fi + o;
    float on = step(0.72, h31(cc + 11.3));
    vec3 ctr = o + vec3(h31(cc+2.1),h31(cc+5.7),h31(cc+8.3))*0.6+0.2;
    float d3 = length(ff - ctr);
    frk = max(frk, on * (1.0 - smoothstep(0.045, 0.085, d3)) * (0.6 + 0.4 * sin(uTime * 2.0 + h31(cc) * 6.28)));
  }
  frk *= step(-0.2, fz) * smoothstep(-5.5, -2.5, sy);
  vec2 ck = vec2(abs(sx) - 1.95, sy + 1.55);
  float chk = max(1.0 - smoothstep(0.05, 0.1, length(ck - vec2(0.0, 0.0))), max(1.0 - smoothstep(0.05, 0.1, length(ck - vec2(0.22, 0.17))), 1.0 - smoothstep(0.05, 0.1, length(ck - vec2(-0.2, 0.2)))));
  frk = max(frk, chk * front);
  c = mix(c, vec3(1.0, 0.86, 0.5), frk);
  gGlow += frk * 0.8;
  diffuseColor.rgb = c;
}`;

function toonMaterial({ color, shade, kind, shared }) {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: rampTexture(shade) });
  m.customProgramCacheKey = () => 'puff-' + kind;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, { uRim: { value: new THREE.Color(PALETTE.rim) }, uSpot: { value: new THREE.Color(PALETTE.spot) } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLoc; varying vec3 vNrm; varying float vKind; attribute float aKind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLoc = position; vNrm = normal; vKind = aKind;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>' + GLSL_COMMON)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (kind === 'cap' ? CAP_FRAG : BODY_FRAG))
      .replace('#include <opaque_fragment>', `
float fr = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.6);
outgoingLight += uRim * fr * 0.34;
outgoingLight += vec3(1.0, 0.7, 0.26) * gGlow;
outgoingLight = mix(outgoingLight, vec3(1.0, 0.93, 0.8), uFlash);
#include <opaque_fragment>`);
  };
  return m;
}

function outlineMaterial(width) {
  const m = new THREE.MeshBasicMaterial({ color: PALETTE.outline, side: THREE.BackSide });
  m.customProgramCacheKey = () => 'puff-outline';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uW = { value: width };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uW;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\ntransformed += normalize(objectNormal) * uW;');
  };
  return m;
}

function softTexture(stops) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 1, 32, 32, 30);
  stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export async function createMonster({ scene } = {}) {
  const gltf = await new GLTFLoader().loadAsync(URL_GLB);
  const model = gltf.scene;
  const root = new THREE.Group(); root.name = 'Puffcap';
  const holder = new THREE.Group(); root.add(holder); holder.add(model);

  const parts = {};
  model.traverse((o) => { if (o.isSkinnedMesh) parts[o.name.replace(/\.\d+$/, '')] = o; });
  const { Cap, Body, Eyes, Sprout } = parts;

  // ---- geometry facts (rest pose, object space) ----
  const bbox = (g) => { g.computeBoundingBox(); return g.boundingBox.clone(); };
  const cc = bbox(Cap.geometry).getCenter(new THREE.Vector3()), bc = bbox(Body.geometry).getCenter(new THREE.Vector3());
  const ecen = bbox(Eyes.geometry).getCenter(new THREE.Vector3());
  const axisOf = (v) => { const a = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)], i = a.indexOf(Math.max(...a)); const r = new THREE.Vector3(); r.setComponent(i, Math.sign(v.getComponent(i))); return r; };
  const up = axisOf(cc.clone().sub(bc));
  const fd = ecen.clone().sub(bc); fd.addScaledVector(up, -fd.dot(up));
  const front = axisOf(fd);
  const side = new THREE.Vector3().crossVectors(up, front).normalize();
  const hrange = (g) => { let lo = 1e9, hi = -1e9; const p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { const h = v.fromBufferAttribute(p, i).dot(up); lo = Math.min(lo, h); hi = Math.max(hi, h); } return [lo, hi]; };
  const [capLo, capHi] = hrange(Cap.geometry);
  const capBB = bbox(Cap.geometry);
  const capR = (capBB.max.clone().sub(capBB.min).length() * 0.5) * 0.62;
  const capAxisC = cc.clone().addScaledVector(up, -cc.dot(up));
  // eye centres
  const eyePos = Eyes.geometry.attributes.position, eL = new THREE.Box3(), eR = new THREE.Box3(), tv = new THREE.Vector3();
  for (let i = 0; i < eyePos.count; i++) { tv.fromBufferAttribute(eyePos, i); (tv.clone().sub(bc).dot(side) > 0 ? eR : eL).expandByPoint(tv); }
  const eyeL = eL.getCenter(new THREE.Vector3()), eyeR = eR.getCenter(new THREE.Vector3());
  const eyeRad = Math.abs(eR.max.clone().sub(eR.min).dot(side)) * 0.5;

  const shared = {
    uUp: { value: up }, uFront: { value: front }, uSide: { value: side },
    uCapC: { value: capAxisC.addScaledVector(up, (capLo + capHi) * 0.5) }, uCapR: { value: capR }, uCapH: { value: new THREE.Vector2(capLo, capHi) },
    uEL: { value: eyeL }, uER: { value: eyeR }, uEr: { value: eyeRad },
    uFlash: { value: 0 }, uBlink: { value: 0 }, uTime: { value: 0 },
  };
  const kinds = { Cap: 0, Sprout: 2, Body: 0, Eyes: 1 };
  for (const [n, mesh] of Object.entries(parts)) {
    const cnt = mesh.geometry.attributes.position.count;
    mesh.geometry.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(cnt).fill(kinds[n] ?? 0), 1));
  }
  const capMat = toonMaterial({ color: PALETTE.cap, shade: PALETTE.capShade, kind: 'cap', shared });
  const bodyMat = toonMaterial({ color: PALETTE.body, shade: PALETTE.bodyShade, kind: 'body', shared });
  capMat.shadowSide = THREE.DoubleSide; Cap.material = capMat; Sprout.material = capMat; Body.material = bodyMat; Eyes.material = bodyMat;
  for (const s of Object.values(parts)) { s.castShadow = true; s.receiveShadow = false; s.frustumCulled = false; }

  // ---- normalise size, feet on y = 0 ----
  const mixer = new THREE.AnimationMixer(model);
  const clip = (n) => gltf.animations.find((a) => a.name.endsWith('|' + n));
  const idle0 = mixer.clipAction(clip('Idle')); idle0.play(); mixer.update(0);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const k = HEIGHT / size.y;
  holder.scale.setScalar(k);
  const baseY = -box.min.y * k;
  holder.position.y = baseY;
  root.updateMatrixWorld(true);
  const gScale = new THREE.Vector3().setFromMatrixScale(Cap.matrixWorld).x;     // geometry units -> metres
  const outlineMats = [];
  for (const s of [Cap, Body]) {
    const om = outlineMaterial(0.012 / gScale); outlineMats.push(om);
    const o = new THREE.SkinnedMesh(s.geometry, om);
    o.bind(s.skeleton, s.bindMatrix); o.frustumCulled = false;
    s.parent.add(o); o.position.copy(s.position); o.quaternion.copy(s.quaternion); o.scale.copy(s.scale);
  }
  const radius = Math.max(size.x, size.z) * k * 0.5;
  idle0.stop();

  // ---- animation ----
  const names = ['idle', 'walk', 'attack', 'hit', 'death'];
  const map = { idle: 'Idle', walk: 'Walk', attack: 'Bite_Front', hit: 'HitRecieve', death: 'Death' };
  const acts = {};
  for (const n of names) { const a = mixer.clipAction(clip(map[n])); a.clampWhenFinished = true; acts[n] = a; }
  const BITE = acts.attack.getClip().duration;
  const attackHitTime = WINDUP + BITE * 0.42;
  const DEATH_CLIP = acts.death.getClip().duration, DEATH_EXTRA = 1.4;
  const durations = { idle: 2.0, walk: acts.walk.getClip().duration, attack: WINDUP + BITE + 0.2, hit: Math.max(0.32, acts.hit.getClip().duration), death: DEATH_CLIP * 0.8 + DEATH_EXTRA };

  let current = null, cur = 'idle', t = 0, loop = true, blinkT = 2.5, blinkClock = 0;
  const FLASH = 0.08;

  const puffTex = softTexture([[0, 'rgba(255,240,205,0.95)'], [0.6, 'rgba(240,215,170,0.5)'], [1, 'rgba(240,215,170,0)']]);
  const sporeTex = softTexture([[0, 'rgba(255,255,230,1)'], [0.35, 'rgba(255,236,150,0.8)'], [1, 'rgba(255,220,120,0)']]);
  const mkSprite = (tex) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 })); sp.visible = false; root.add(sp); return sp; };
  const puffs = Array.from({ length: 9 }, (_, i) => ({ sp: mkSprite(puffTex), dir: new THREE.Vector3(Math.cos(i * 2.4), 0.5 + (i % 3) * 0.25, Math.sin(i * 2.4)), s: 0.4 + (i % 4) * 0.1 }));
  const spores = Array.from({ length: 22 }, (_, i) => ({ sp: mkSprite(sporeTex), a: i * 2.4, r: 0.1 + (i % 5) * 0.06, delay: (i % 11) * 0.07, life: 0.9 + (i % 4) * 0.15, s: 0.05 + (i % 3) * 0.025 }));
  // ---- spawn: squash-and-stretch pop plus one billboard burst (dust puffs + glowing spores), a single draw call, hidden when done ----
  const SPAWN_T = 0.5, SPAWN_FX = 1.5;
  const burst = (() => {
    const nD = 11, nS = 14, N = nD + nS, pos = new Float32Array(N * 4 * 3), C = new Float32Array(N * 8), A = new Float32Array(N * 16), K = new Float32Array(N * 12), idx = [];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; let sd = 7;
    const rr = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    for (let i = 0; i < N; i++) {
      const dust = i < nD, ang = (i / (dust ? nD : nS)) * 6.283 + rr() * 0.5;
      const a = dust ? [ang, 0.45 + rr() * 0.4, 0.55 + rr() * 0.25, 0.13 + rr() * 0.1] : [ang, 0.12 + rr() * 0.3, 0.9 + rr() * 0.3, 0.035 + rr() * 0.03];
      const k = dust ? [0, 0.6 + rr() * 0.5, rr() * 0.05] : [1, 0.5 + rr() * 0.45, rr() * 0.2];
      for (let c = 0; c < 4; c++) { const v = i * 4 + c; C.set(corners[c], v * 2); A.set(a, v * 4); K.set(k, v * 3); }
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.BufferAttribute(C, 2)); g.setAttribute('aA', new THREE.BufferAttribute(A, 4)); g.setAttribute('aK', new THREE.BufferAttribute(K, 3)); g.setIndex(idx);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } },
      vertexShader: `attribute vec2 aC; attribute vec4 aA; attribute vec3 aK; uniform float uT; varying vec2 vC; varying float vA; varying float vKind;
        void main(){ float t = uT - aK.z; float u = t / aA.z; float ease = 1.0 - exp(-5.0 * max(t, 0.0)); vec3 p = vec3(cos(aA.x), 0.0, sin(aA.x)) * aA.y * ease; float sz = aA.w;
          if (aK.x < 0.5) { p.y = 0.13 + 0.2 * ease * aK.y; sz *= 0.6 + 1.1 * u; vA = (1.0 - u) * (1.0 - u) * 0.75 * smoothstep(0.0, 0.08, u); }
          else { p.y = 0.12 + aK.y * t; p.xz += vec2(sin(t * 6.0 + aA.x), cos(t * 5.0 + aA.x)) * 0.03; sz *= 1.0 - 0.5 * u; vA = sin(clamp(u, 0.0, 1.0) * 3.14159) * 0.95; }
          float vis = step(0.0, t) * step(u, 1.0); vA *= vis; sz *= vis;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); mv.xy += aC * sz; gl_Position = projectionMatrix * mv; vC = aC; vKind = aK.x; }`,
      fragmentShader: `varying vec2 vC; varying float vA; varying float vKind;
        void main(){ float d = length(vC); float a = smoothstep(1.0, 0.3, d) * vA; vec3 col = vKind < 0.5 ? vec3(0.96, 0.9, 0.74) : vec3(1.0, 0.86, 0.45) * (1.0 + 0.8 * smoothstep(0.6, 0.0, d));
          gl_FragColor = vec4(col, a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
        }` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 4; root.add(mesh); return mesh;
  })();
  let spawnT = -1;
  const startSpawn = () => { spawnT = 0; burst.material.uniforms.uT.value = 0; burst.visible = true; };

  const hideFx = () => { puffs.forEach((p) => { p.sp.visible = false; }); spores.forEach((p) => { p.sp.visible = false; }); };

  function play(name, { loop: lp, fade = 0.12, timeScale = 1 } = {}) {
    if (!acts[name]) return 0;
    const wasDead = cur === 'death', first = current === null;
    cur = name; t = 0;
    loop = lp === undefined ? (name === 'idle' || name === 'walk') : lp;
    const a = acts[name];
    a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    a.timeScale = timeScale;
    if (current && current !== a) current.fadeOut(fade);
    a.reset(); a.setEffectiveWeight(1); a.fadeIn(fade); a.play(); current = a;
    if (name === 'attack') { a.paused = true; a.time = 0; }
    shared.uFlash.value = 0;
    if (name !== 'death') { hideFx(); holder.visible = true; }
    if (name === 'idle' && (wasDead || first)) startSpawn();
    return durations[name] / timeScale;
  }

  const sm = (x) => x * x * (3 - 2 * x);
  function update(dt) {
    t += dt;
    const S = (x, y, z) => holder.scale.set(k * x, k * y, k * z);
    holder.position.set(0, baseY, 0); holder.rotation.set(0, 0, 0);
    shared.uFlash.value = 0;
    if (cur === 'attack') {
      const ts = acts.attack.timeScale, wu = WINDUP / ts;
      if (t < wu) {
        // anticipation: slow crouch + lean back (0-70 %), then a deeper tremble squash (70-100 %)
        const u = t / wu, a1 = sm(Math.min(1, u / 0.7)), a2 = u > 0.7 ? (u - 0.7) / 0.3 : 0;
        const tr = Math.sin(t * 70) * 0.014 * a2;
        S(1 + 0.18 * a1 + 0.06 * a2, 1 - 0.26 * a1 - 0.08 * a2, 1 + 0.18 * a1 + 0.06 * a2);
        holder.rotation.x = -0.34 * a1; holder.position.x = tr; holder.position.z = -0.1 * a1;
      } else {
        if (acts.attack.paused) acts.attack.paused = false;
        const u = Math.min(1, (t - wu) / ((BITE + 0.2) / ts));
        const hop = Math.sin(Math.min(1, u / 0.8) * Math.PI);          // airborne arc
        const stretch = u < 0.3 ? sm(u / 0.3) : Math.max(0, 1 - (u - 0.3) / 0.5);
        const land = u > 0.8 ? Math.sin(((u - 0.8) / 0.2) * Math.PI) : 0;
        S(1 - 0.08 * stretch + 0.16 * land, 1 + 0.16 * stretch - 0.2 * land, 1 - 0.08 * stretch + 0.16 * land);
        holder.position.y = baseY + 0.3 * hop; holder.position.z = 0.4 * sm(Math.min(1, u / 0.5)) * (u < 0.8 ? 1 : 1 - (u - 0.8) / 0.2);
        holder.rotation.x = 0.35 * stretch - 0.1 * (1 - stretch) * (u < 0.3 ? 1 : 0);
      }
    } else if (cur === 'hit') {
      const d = durations.hit, u = Math.min(1, t / d), s = Math.sin(u * Math.PI) * Math.pow(1 - u, 0.5);
      S(1 + 0.24 * s, 1 - 0.32 * s, 1 + 0.24 * s);
      holder.rotation.x = -0.22 * s; holder.position.z = -0.08 * s;
      shared.uFlash.value = t < FLASH ? 0.5 * (1 - t / FLASH) : 0;   // QA fix: softer, fading hit flash (was 0.9 flat white)
    } else if (cur === 'death') {
      const tp = DEATH_CLIP * 0.8;
      S(1, 1, 1);
      if (t > tp) {
        const u = Math.min(1, (t - tp) / 0.7), s = 1 - u * u * 0.9;
        S(s, s, s);
        puffs.forEach((p, i) => {
          p.sp.visible = u < 1.001; const r = u * (0.55 + (i % 3) * 0.14);
          p.sp.position.set(p.dir.x * r, 0.14 + p.dir.y * u * 0.6, p.dir.z * r);
          const sc = p.s * (0.7 + u * 1.7); p.sp.scale.set(sc, sc, 1);
          p.sp.material.opacity = Math.sin(Math.min(1, u * 1.1) * Math.PI) * 0.8;
        });
        if (u >= 1) holder.visible = false;
        // spores drift up with a sway and fade
        spores.forEach((p) => {
          const l = (t - tp - p.delay) / p.life;
          p.sp.visible = l > 0 && l < 1;
          if (!p.sp.visible) return;
          p.sp.position.set(Math.cos(p.a + l * 2.2) * (p.r + l * 0.18), 0.2 + l * 1.0 + Math.sin(l * 6 + p.a) * 0.03, Math.sin(p.a + l * 2.2) * (p.r + l * 0.18));
          const sc = p.s * (0.6 + l * 0.9); p.sp.scale.set(sc, sc, 1);
          p.sp.material.opacity = Math.sin(l * Math.PI) * 0.9;
        });
      }
    } else {
      S(1, 1, 1);
    }
    // spawn pop: stretch up from nothing, overshoot, land with a squash
    if (spawnT >= 0) {
      spawnT += dt; burst.material.uniforms.uT.value = spawnT;
      const u = Math.min(1, spawnT / SPAWN_T), e = u - 1, s = 1 + 3.2 * e * e * e + 2.2 * e * e;
      const st = u < 0.4 ? 1 - u / 0.4 : 0, q = Math.sin(Math.min(1, Math.max(0, (u - 0.4) / 0.35)) * Math.PI) * 0.15;
      const sxz = Math.max(0.001, s * (1 - 0.15 * st + q)), sy = Math.max(0.001, s * (1 + 0.25 * st - 1.3 * q));
      holder.scale.x *= sxz; holder.scale.z *= sxz; holder.scale.y *= sy;
      holder.position.y += 0.18 * Math.sin(Math.min(1, u / 0.5) * Math.PI) * (u < 0.5 ? 1 : 0);
      if (spawnT > SPAWN_FX) { spawnT = -1; burst.visible = false; }
    }
    shared.uTime.value += dt;
    // blink (not while hit / dying)
    blinkClock += dt;
    let b = 0;
    if (cur !== 'death' && cur !== 'hit') { if (blinkClock > blinkT) { const u = (blinkClock - blinkT) / 0.16; b = u < 1 ? Math.sin(u * Math.PI) : 0; if (u >= 1) { blinkClock = 0; blinkT = 2.2 + ((t * 7.3) % 1.8); } } }
    shared.uBlink.value = b;
    mixer.update(dt);
  }

  const api = {
    root, update, play, names, radius, height: HEIGHT, attackHitTime,
    dispose() { scene && scene.remove(root); },
  };
  if (scene) scene.add(root);
  play('idle');
  return api;
}
