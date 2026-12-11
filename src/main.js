// Boot and main loop. Loads the feature modules; each exports init(game) (async ok) and update(dt).
// A module that fails to load is reported in the error box and skipped, so parts can be built in parallel.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createRupturePass } from './fx/rupture.js';
import { game } from './game.js';
import { createProgress } from './progress.js';
import { createCamera } from './camera.js';
import { derive, mergeMods } from './stats.js';
import { initSettings } from './settings.js';

const ORDER = ['world', 'hero', 'monsters', 'echoes', 'combat', 'loot', 'audio', 'ui']; // init and update order
const errBox = document.getElementById('err');
// The box never takes taps (index.html: pointer-events none) and hides 20 s after the last message; the console keeps every message.
const report = (msg) => { errBox.style.display = 'block'; errBox.textContent += msg + '\n'; console.error(msg); clearTimeout(errBox._t); errBox._t = setTimeout(() => { errBox.style.display = 'none'; errBox.textContent = ''; }, 20000); };
// A script from another origin gives only "Script error." (no file, no error object). On iPhone Safari that is a script that Safari
// or an extension runs in the page, for example when the Share sheet opens. It is not a game error: log it, show it only with ?debug.
// Every error from the game's own files (same origin) still shows in the box.
window.addEventListener('error', e => {
  const own = !!e.error || (e.filename || '').startsWith(location.origin);
  if (own) return report('Error: ' + e.message);
  console.warn(`runeblade: error outside the game files ignored: ${e.message} (${e.filename || 'no file'})`);
  if (location.search.includes('debug')) report(`Note (not a game error, ?debug only): ${e.message} from ${e.filename || 'a script of another origin'}`);
});
window.addEventListener('unhandledrejection', e => report('Error: ' + (e.reason?.message || e.reason)));
const seen = new Set(); // each distinct error message is reported once
const fail = (key, e) => { const m = `${key}: ${e?.message || e}`; if (!seen.has(m)) { seen.add(m); report(m); } };
const query = new URLSearchParams(location.search), PERF = query.has('perf') || query.has('debug');

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false }); // composer targets are not multisampled anyway
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = false; // reset once per frame so the counts cover all passes
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.5, 0.82);
composer.addPass(bloom);
const rupturePass = createRupturePass(composer); // Rune Rupture impact frames (fx/rupture.js): disabled between casts, so it costs nothing
composer.addPass(rupturePass);
composer.addPass(new OutputPass());
Object.assign(game, { scene, camera, renderer, composer, rupturePass, layer: document.getElementById('layer') });
initSettings(game);

// Graphics presets. pr = max pixel ratio, bloom = bloom resolution factor (0 = off, no composer), shadow = sun shadow map size (0 = off).
const LEVELS = ['low', 'medium', 'high'];
const PRESET = { low: { pr: 1, bloom: 0, shadow: 0 }, medium: { pr: 1.5, bloom: 0.5, shadow: 1024 }, high: { pr: 2, bloom: 1, shadow: 2048 } };
const gfx = game.gfx = { level: 'medium', pr: 1, bloom: true }; // level = the level in use (also in Auto)
const auto = { idx: 1, t0: 0, n: 0, lo: 0, hi: 0, lastUp: false, noUp: false };
let dirty = true; // draw the next frame even while paused

function resize() {
  const w = window.innerWidth, h = window.innerHeight, P = PRESET[gfx.level], pr = Math.min(window.devicePixelRatio || 1, P.pr);
  gfx.pr = pr; gfx.w = w; gfx.h = h; gfx.bloom = bloom.enabled = P.bloom > 0; // low keeps the composer (OutputPass tone-maps glow sprites too), only bloom is off
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
  composer.setPixelRatio(pr); composer.setSize(w, h);
  if (P.bloom) bloom.setSize(w * pr * P.bloom, h * pr * P.bloom); // bloom halves its input again; 0.5 = half the screen resolution
  camera.aspect = w / h; camera.updateProjectionMatrix();
  dirty = true;
}
function applyGfx() {
  const q = game.settings.quality, lv = q === 'auto' ? LEVELS[auto.idx] : q;
  gfx.level = lv; resize(); game.world?.setShadowQuality?.(PRESET[lv].shadow);
  auto.t0 = 0; auto.lo = auto.hi = 0;
}
window.addEventListener('resize', resize); resize();
// iPhone (home screen app): after a turn the resize event can come before the new size is final. Check the size twice a second.
setInterval(() => { if (window.innerWidth !== gfx.w || window.innerHeight !== gfx.h) resize(); }, 500);
let lastQ = game.settings.quality, lastCap = game.settings.fpsCap;
game.on('settings', s => { if (s.quality !== lastQ) { lastQ = s.quality; applyGfx(); } if (s.fpsCap !== lastCap) { lastCap = s.fpsCap; auto.t0 = 0; } dirty = true; });

// Auto quality: 5 s windows of average FPS. Down after 2 low windows, up after 3 good ones; no more steps up after an up-then-down.
function autoWindow(fps) {
  if (game.settings.quality !== 'auto') return;
  const cap = game.settings.fpsCap;
  if (fps < 0.85 * cap) { auto.lo++; auto.hi = 0; } else if (fps > 0.97 * cap) { auto.hi++; auto.lo = 0; } else auto.lo = auto.hi = 0;
  if (auto.lo >= 2 && auto.idx > 0) { if (auto.lastUp) auto.noUp = true; auto.lastUp = false; auto.idx--; applyGfx(); }
  else if (auto.hi >= 3 && auto.idx < 2 && !auto.noUp) { auto.lastUp = true; auto.idx++; applyGfx(); }
}

game.progress = createProgress(game);
game.cam = createCamera(game, canvas);
// stats follow buffs: combat.js may call game.refreshStats() when buffs change
// gear (equipped items) adds to the buffs; HP is clamped when max HP goes down (unequip)
game.refreshStats = () => {
  const p = game.progress;
  game.stats = derive(p.alloc, p.level, mergeMods(game.combat?.statMods?.(), p.gearMods()), p.stage()); // C3: Keen Edge from Rune Awakening
  const h = game.hero; if (h && h.hp > game.stats.maxHp) h.hp = game.stats.maxHp;
};

const mods = []; // { name, m, upd, rnd, uf, rf }: upd / rnd turn false after 60 failing frames in a row
const loading = document.getElementById('loading');
for (const name of ORDER) {
  try {
    loading.textContent = `Loading ${name}…`;
    const m = await import(`./${name}.js`);
    await m.init?.(game);
    mods.push({ name, m, upd: true, rnd: true, uf: 0, rf: 0 });
  } catch (e) { report(`Module ${name} failed: ${e.message}`); }
}
loading.remove();
applyGfx();
game.refreshStats();
game.emit('ready', game);
window.ready = true; // for test drivers

// Save the hero position every 5 s, and at once when the app goes to the background.
const savePos = () => { const h = game.hero; if (h?.alive && h.pos) game.progress.savePos(h.pos.x, h.pos.z); };
setInterval(() => { if (!game.paused) savePos(); }, 5000);
// Auto-pause when the app is hidden (app switch, call, lock) or the phone turns portrait. ui.js shows "Paused" and resumes on tap.
const noAuto = location.search.includes('noautopause');
const autoPause = () => { savePos(); game.progress.flush?.(); if (noAuto) return; if (!game.paused) { game.paused = true; game.autoPaused = true; game.emit('autoPause', {}); } };
document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
window.addEventListener('pagehide', autoPause);
window.addEventListener('blur', autoPause);
window.matchMedia('(orientation: portrait)').addEventListener?.('change', e => { if (e.matches) autoPause(); });
// Graphics context loss (readiness step 3). iPhone Safari can drop the WebGL context (memory pressure, long time in the background).
// three.js calls preventDefault and rebuilds its GL state on restore; geometries, textures and programs upload again on the next draw.
// The game pauses (save flushed), skips drawing while lost, and on restore sets sizes and the shadow map again.
let ctxLost = false, ctxTimer = 0;
game.contextRestores = 0;
canvas.addEventListener('webglcontextlost', () => {
  ctxLost = game.contextLost = true; autoPause(); game.emit('contextLost', {});
  ctxTimer = setTimeout(() => report('Graphics were reset by the system. If the screen stays black, close and open the game again.'), 5000);
});
canvas.addEventListener('webglcontextrestored', () => {
  ctxLost = game.contextLost = false; clearTimeout(ctxTimer); game.contextRestores++;
  applyGfx(); dirty = true; game.emit('contextRestored', {});
});
game.resume = () => { game.paused = false; game.autoPaused = false; game.input.attackHeld = false; game.emit('resume', {}); };

// Service worker: a new version waits until the player taps "Update ready" (ui/overlay.js), then the page reloads once.
if ('serviceWorker' in navigator && location.protocol !== 'file:' && !location.search.includes('nosw')) {
  const sw = navigator.serviceWorker, hadCtl = !!sw.controller;
  const ready = w => game.emit('updateReady', { apply: () => w.postMessage({ type: 'SKIP_WAITING' }) });
  sw.register('./sw.js').then(reg => {
    if (reg.waiting && sw.controller) ready(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && sw.controller) ready(w); }); });
  }).catch(() => {});
  let reloaded = false;
  sw.addEventListener('controllerchange', () => { if (hadCtl && !reloaded) { reloaded = true; location.reload(); } });
}

// ?perf / ?debug overlay: FPS, frame times, draw calls, triangles (all passes), monsters, fx particles, quality.
let perfEl = null; const pf = { t: 0, n: 0, work: 0 };
if (PERF) {
  perfEl = document.createElement('div');
  perfEl.style.cssText = 'position:fixed;top:2px;left:50%;transform:translateX(-50%);z-index:95;pointer-events:none;background:#000a;color:#9fe;font:11px/1.35 monospace;padding:2px 8px;border-radius:6px;white-space:pre;text-align:center';
  document.body.appendChild(perfEl);
}
// Resource counters (readiness step 3). "measured" = read from the renderer or the browser. "est" = computed from sizes in bytes:
// no browser API reports GPU memory, and drivers pad and compress, so est is a guide, not a reading. jsHeapMB is Chromium only (null on Safari).
const TEX_KEYS = ['map', 'emissiveMap', 'aoMap', 'normalMap', 'alphaMap', 'gradientMap', 'lightMap', 'bumpMap'];
const est = { t: -1e9, textureMB: 0, geometryMB: 0, renderTargetMB: 0 };
function texBytes(t) {
  const im = t.image, w = im?.width || 0, h = im?.height || 0;
  const mip = t.generateMipmaps && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter ? 4 / 3 : 1;
  return w * h * (t.isDataTexture && t.format === THREE.RedFormat ? 1 : 4) * mip;
}
function estimateMemory(now) {
  if (now - est.t < 2000) return est; // a scene walk every 2 s, not every frame
  est.t = now;
  const texs = new Set(), geos = new Set(); let geo = 0, rt = 0;
  scene.traverse(o => {
    if (o.geometry && !geos.has(o.geometry)) { geos.add(o.geometry); for (const a of Object.values(o.geometry.attributes)) geo += a.array.byteLength; geo += o.geometry.index?.array.byteLength || 0; }
    if (o.isInstancedMesh) geo += o.instanceMatrix.array.byteLength + (o.instanceColor?.array.byteLength || 0);
    if (o.isSkinnedMesh) geo += o.skeleton.bones.length * 64; // bone matrices
    for (const m of o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []) for (const k of TEX_KEYS) if (m[k]?.isTexture) texs.add(m[k]);
    if (o.isLight && o.castShadow && o.shadow?.map) rt += o.shadow.map.width * o.shadow.map.height * 4;
  });
  let tex = 0; const srcs = new Set(); for (const t of texs) { if (srcs.has(t.source)) continue; srcs.add(t.source); tex += texBytes(t); } // three shares one upload per source
  rt += 2 * composer.renderTarget1.width * composer.renderTarget1.height * 8; // 2 half-float RGBA targets; bloom mips not counted
  est.textureMB = tex / 1048576; est.geometryMB = geo / 1048576; est.renderTargetMB = rt / 1048576;
  return est;
}
game.perfStats = () => {
  const i = renderer.info, e = estimateMemory(performance.now()), heap = performance.memory?.usedJSHeapSize;
  return {
    measured: { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length ?? 0, jsHeapMB: heap ? +(heap / 1048576).toFixed(1) : null },
    estimated: { textureMB: +e.textureMB.toFixed(1), geometryMB: +e.geometryMB.toFixed(1), renderTargetMB: +e.renderTargetMB.toFixed(1) },
    gfx: { level: gfx.level, pr: gfx.pr, w: gfx.w, h: gfx.h }, contextRestores: game.contextRestores,
  };
};
function perfTick(now, work) {
  pf.n++; pf.work += work;
  if (!pf.t) pf.t = now;
  if (now - pf.t < 500) return;
  const s = game.perfStats(), m = s.measured, e = s.estimated;
  const i = renderer.info.render, ms = game.monsters, el = now - pf.t;
  let act = 0; for (let k = 0; k < ms.length; k++) if (ms[k].alive && ms[k].obj) act++;
  const al = game.allies?.list || []; let ech = 0; for (let k = 0; k < al.length; k++) if (al[k].rig) ech++; // echoes with a rig
  perfEl.textContent = `${(pf.n * 1000 / el).toFixed(0)} fps  ${(el / pf.n).toFixed(1)} ms  cpu ${(pf.work / pf.n).toFixed(1)} ms\n` +
    `calls ${i.calls}  tris ${(i.triangles / 1000).toFixed(0)}k  mon ${act}${al.length ? '  echo ' + ech + '/' + al.length : ''}${game.fxCount !== undefined ? '  fx ' + game.fxCount : ''}\n` +
    `${game.settings.quality}${game.settings.quality === 'auto' ? '>' + gfx.level : ''}  pr ${gfx.pr}  cap ${game.settings.fpsCap}\n` +
    `geo ${m.geometries}  tex ${m.textures}  prog ${m.programs}  heap ${m.jsHeapMB ?? 'n/a'}${m.jsHeapMB ? ' MB' : ''}${game.contextRestores ? '  ctx ' + game.contextRestores : ''}\n` +
    `est MB: tex ${e.textureMB}  geo ${e.geometryMB}  rt ${e.renderTargetMB}`;
  pf.t = now; pf.n = 0; pf.work = 0;
}

// Camera change test for the paused redraw (position, rotation, zoom).
const lc = [NaN, 0, 0, 0, 0, 0, 0, 0];
function camMoved() {
  const p = camera.position, q = camera.quaternion;
  const moved = p.x !== lc[0] || p.y !== lc[1] || p.z !== lc[2] || q.x !== lc[3] || q.y !== lc[4] || q.z !== lc[5] || q.w !== lc[6] || camera.zoom !== lc[7];
  lc[0] = p.x; lc[1] = p.y; lc[2] = p.z; lc[3] = q.x; lc[4] = q.y; lc[5] = q.z; lc[6] = q.w; lc[7] = camera.zoom;
  return moved;
}

let lastT = performance.now(), tick = lastT, lastDraw = 0, pausedFrames = 0, first = true;
function frame() {
  requestAnimationFrame(frame); // first, so an error below cannot stop the loop
  const t0 = performance.now(), cap = game.settings.fpsCap || 60;
  const iv = 1000 / cap, el = t0 - tick;
  if (el < iv - 1) return; // fps cap: skip this display frame; the carry keeps the average at the cap on 120/144 Hz screens
  tick = t0 - (el >= iv && el < iv * 2 ? el - iv : 0);
  const dt = Math.min((t0 - lastT) / 1000, 0.05); lastT = t0;
  const paused = game.paused;
  if (!paused) {
    pausedFrames = 0; game.time += dt;
    for (const e of mods) {
      if (!e.upd) continue;
      try { e.m.update?.(dt, game.time); e.uf = 0; } catch (err) { fail(`${e.name}.update`, err); if (++e.uf >= 60) { e.upd = false; report(`${e.name}.update stopped after 60 failing frames`); } }
    }
  }
  try { game.cam.update(dt, first); } catch (err) { fail('cam.update', err); }
  first = false;
  for (const e of mods) {
    if (!e.rnd || !e.m.render) continue;
    try { e.m.render(dt); e.rf = 0; } catch (err) { fail(`${e.name}.render`, err); if (++e.rf >= 60) { e.rnd = false; report(`${e.name}.render stopped after 60 failing frames`); } }
  }
  game.input.pressed.clear();
  // while paused, draw only on the first frame, after a camera or setting change, and at 2 fps as a fallback
  const moved = camMoved(), firstP = paused && pausedFrames++ === 0;
  if (paused && !dirty && !firstP && !moved && t0 - lastDraw < 500) return;
  dirty = false; lastDraw = t0;
  renderer.info.reset();
  if (ctxLost) return; // nothing to draw into until the context is restored
  try { composer.render(); } catch (err) { fail('render', err); }
  if (perfEl) perfTick(t0, performance.now() - t0);
  if (paused || document.hidden) auto.t0 = 0;
  else if (!auto.t0) { auto.t0 = t0; auto.n = 0; }
  else if (++auto.n && t0 - auto.t0 >= 5000) { const fps = auto.n * 1000 / (t0 - auto.t0); auto.t0 = 0; autoWindow(fps); }
}
frame();
