// Boot and main loop. Loads the feature modules; each exports init(game) (async ok) and update(dt).
// A module that fails to load is reported in the error box and skipped, so parts can be built in parallel.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { game } from './game.js';
import { createProgress } from './progress.js';
import { createCamera } from './camera.js';
import { derive } from './stats.js';

const ORDER = ['world', 'hero', 'monsters', 'combat', 'ui']; // init and update order
const errBox = document.getElementById('err');
const report = (msg) => { errBox.style.display = 'block'; errBox.textContent += msg + '\n'; console.error(msg); };
window.addEventListener('error', e => report('Error: ' + e.message));
window.addEventListener('unhandledrejection', e => report('Error: ' + (e.reason?.message || e.reason)));

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.55, 0.5, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());
Object.assign(game, { scene, camera, renderer, composer, layer: document.getElementById('layer') });

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); composer.setSize(w, h); bloom.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize); resize();

game.progress = createProgress(game);
game.cam = createCamera(game, canvas);
// stats follow buffs: combat.js may call game.refreshStats() when buffs change
game.refreshStats = () => { game.stats = derive(game.progress.alloc, game.progress.level, game.combat?.statMods?.() || {}); };

const mods = [];
const loading = document.getElementById('loading');
for (const name of ORDER) {
  try {
    loading.textContent = `Loading ${name}…`;
    const m = await import(`./${name}.js`);
    await m.init?.(game);
    mods.push({ name, m });
  } catch (e) { report(`Module ${name} failed: ${e.message}`); }
}
loading.remove();
game.refreshStats();
game.emit('ready', game);
window.ready = true; // for test drivers

// Save the hero position every 5 s, and at once when the app goes to the background.
const savePos = () => { const h = game.hero; if (h?.alive && h.pos) game.progress.savePos(h.pos.x, h.pos.z); };
setInterval(() => { if (!game.paused) savePos(); }, 5000);
// Auto-pause when the app is hidden (app switch, call, lock). ui.js shows "Paused" and resumes on tap.
const noAuto = location.search.includes('noautopause');
const autoPause = () => { savePos(); if (noAuto) return; if (!game.paused) { game.paused = true; game.autoPaused = true; game.emit('autoPause', {}); } };
document.addEventListener('visibilitychange', () => { if (document.hidden) autoPause(); });
window.addEventListener('pagehide', autoPause);
window.addEventListener('blur', autoPause);
game.resume = () => { game.paused = false; game.autoPaused = false; game.input.attackHeld = false; game.emit('resume', {}); };

const clock = new THREE.Clock();
let first = true;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (!game.paused) {
    game.time += dt;
    for (const { name, m } of mods) { try { m.update?.(dt, game.time); } catch (e) { report(`${name}.update: ${e.message}`); m.update = null; } }
  }
  game.cam.update(dt, first); first = false;
  for (const { m } of mods) m.render?.(dt); // optional per-frame UI work that also runs while paused
  game.input.pressed.clear();
  composer.render();
  requestAnimationFrame(frame);
}
frame();
