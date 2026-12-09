// Runeblade visual PoC – integrator: renderer, post, module loading (real or stand-in), game loop.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createFollowCamera } from './camera.js';
import { createInput } from './input.js';
import { createViews } from './views.js';
import { createPerf } from './perf.js';

const Q = new URLSearchParams(location.search);
const quality = Q.get('quality') === 'low' ? 'low' : 'high';
const clean = Q.has('clean');
// Real modules are used once the integrator has checked them; ?real=all (or ?real=env,hero) tries the others, ?stub=env,hero forces stand-ins.
const VERIFIED = new Set(['env', 'hero', 'monster', 'fx', 'hud']);
const realQ = (Q.get('real') || '').split(',').filter(Boolean);
const stubs = new Set((Q.get('stub') || '').split(',').filter(Boolean));
for (const n of ['env', 'hero', 'monster', 'fx', 'hud']) if (!VERIFIED.has(n) && !realQ.includes('all') && !realQ.includes(n)) stubs.add(n);
const ASPECT = 19.5 / 9;
const BASE_H = 390;

const stage = document.getElementById('stage');
const hudRoot = document.getElementById('hud');
if (clean) document.body.classList.add('clean');

// ---------- Renderer and post ----------
const renderer = new THREE.WebGLRenderer({ antialias: quality === 'low', powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1;
renderer.shadowMap.enabled = quality !== 'low';
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const dpr = quality === 'low' ? 1 : Math.min(devicePixelRatio || 1, 2);
renderer.setPixelRatio(dpr);
stage.prepend(renderer.domElement);

const scene = new THREE.Scene();
const rig = createFollowCamera({ aspect: ASPECT, viewHeightPx: BASE_H });
const camera = rig.camera;

let composer = null, bloom = null;
if (quality !== 'low') {
  // MSAA on the HDR target (no FXAA shader in the r170 lib copy).
  const rt = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  // UnrealBloomPass renders its bright pass and blur mips at half of the given size.
  bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.55, 0.45, 1.0);
  bloom.threshold = Number(Q.get('bloomth') || 1.0);   // only linear HDR > 1 (emissive) blooms
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
}

let views = null, ready = false;   // set at the end of boot; input before that is ignored
const view = { w: 844, h: 390 };
function fit() {
  const W = innerWidth, H = innerHeight;
  let w = W, h = W / ASPECT;
  if (h > H) { h = H; w = H * ASPECT; }
  w = Math.round(w); h = Math.round(h);
  // Default: render at the true iPhone size (844 x 390 CSS px) and scale the stage up with CSS,
  // so the GPU draws the same pixel count as the phone. ?full renders at the window size.
  let s = 1;
  if (!Q.has('full')) { s = Math.min(W / 844, H / 390); w = 844; h = 390; }
  view.w = w; view.h = h;
  stage.style.width = w + 'px'; stage.style.height = h + 'px';
  stage.style.transform = `translate(-50%, -50%) scale(${s})`;
  renderer.setSize(w, h);
  if (composer) { composer.setPixelRatio(dpr); composer.setSize(w, h); }
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
fit();
addEventListener('resize', fit);

// ---------- Stand-ins (same contract as ART.md) ----------
const Stand = {
  async env({ scene }) {
    scene.background = new THREE.Color(0x9cc7e8);
    scene.fog = new THREE.Fog(0x9cc7e8, 30, 80);
    scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x5f6e34, 1.1));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
    sun.position.set(7, 11, 6); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 40 });
    sun.shadow.bias = -0.0005; scene.add(sun, sun.target);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x6f9a48, roughness: 1 }));
    g.rotation.x = -Math.PI / 2; g.receiveShadow = true; scene.add(g);
    return { update() {}, arenaCenter: new THREE.Vector3(), spawn: { hero: new THREE.Vector3(-2.4, 0, 0.6), monster: new THREE.Vector3(2.4, 0, -0.6) }, heightAt: () => 0, sun };
  },
  async hero({ scene }) {
    const D = { idle: 2, walk: 1, run: 0.7, attack1: 0.55, attack2: 0.55, attack3: 0.75, cast: 0.8, dodge: 0.5, hit: 0.4, death: 1.2 };
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.8, 4, 12), new THREE.MeshStandardMaterial({ color: 0x3a4766 }));
    body.position.y = 0.7; body.castShadow = true; root.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 16, 12), new THREE.MeshStandardMaterial({ color: 0xf0c9a8 }));
    head.position.y = 1.32; head.castShadow = true; root.add(head);
    const arm = new THREE.Group(); arm.position.set(0.36, 0.95, 0); root.add(arm);
    const sword = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, 0.12), new THREE.MeshStandardMaterial({ color: 0xc8ccd8, emissive: 0xff5a2a, emissiveIntensity: 0.4 }));
    sword.position.set(0, 0.5, 0.25); sword.rotation.x = 0.4; sword.castShadow = true; arm.add(sword);
    const tip = new THREE.Object3D(); tip.position.y = 0.5; sword.add(tip);
    const base = new THREE.Object3D(); base.position.y = -0.5; sword.add(base);
    scene.add(root);
    let cur = 'idle', t = 0, loop = true;
    return {
      root, names: Object.keys(D), height: 1.6, hairStyles: 1,
      play(n, { loop: l = false, timeScale = 1 } = {}) { cur = n; t = 0; loop = l; return (D[n] || 1) / timeScale; },
      update(dt) {
        t += dt; const k = Math.min(1, t / (D[cur] || 1));
        arm.rotation.set(0, 0, 0); body.rotation.set(0, 0, 0);
        if (cur.startsWith('attack')) arm.rotation.x = -2.2 + k * 3.2;
        else if (cur === 'cast') arm.rotation.x = -2.6 * Math.sin(k * Math.PI);
        else if (cur === 'hit') body.rotation.x = -0.3 * Math.sin(k * Math.PI);
        else if (cur === 'run' || cur === 'walk') body.position.y = 0.7 + Math.abs(Math.sin(t * 10)) * 0.06;
      },
      weaponTipWorld: (o) => tip.getWorldPosition(o), weaponBaseWorld: (o) => base.getWorldPosition(o),
      setHair() {}, setHairColor() {},
    };
  },
  async monster({ scene }) {
    const D = { idle: 2, walk: 1, attack: 1.0, hit: 0.35, death: 1.0 };
    const root = new THREE.Group();
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.5, 16), new THREE.MeshStandardMaterial({ color: 0x7a3b2e }));
    m.position.y = 0.75; m.castShadow = true; root.add(m);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
    eye.position.set(0, 1.0, 0.42); root.add(eye);
    scene.add(root);
    let cur = 'idle', t = 0;
    return {
      root, names: Object.keys(D), radius: 0.7, height: 1.5, attackHitTime: 0.5,
      play(n, { timeScale = 1 } = {}) { cur = n; t = 0; return (D[n] || 1) / timeScale; },
      update(dt) {
        t += dt; const k = Math.min(1, t / D[cur]);
        m.scale.set(1, 1, 1); m.rotation.x = 0;
        if (cur === 'death') m.scale.y = Math.max(0.05, 1 - k);
        else if (cur === 'attack') m.rotation.x = k < 0.5 ? -0.3 * k * 2 : 0.5 * Math.sin((k - 0.5) * 2 * Math.PI);
        else if (cur === 'hit') m.scale.setScalar(1 - 0.12 * Math.sin(k * Math.PI));
      },
    };
  },
  fx() {
    const timers = [];
    return {
      update(dt) { for (let i = timers.length - 1; i >= 0; i--) if ((timers[i].t -= dt) <= 0) { timers[i].f(); timers.splice(i, 1); } },
      slash() {}, trail() {}, impact() {}, shake() {},
      rupture(o, d, onImpact) { timers.push({ t: 0.3, f: onImpact }); },
    };
  },
  hud(root, { onAttack, onSkill }) {
    root.innerHTML = `<div style="position:absolute;left:12px;top:10px;width:180px;height:10px;background:#300;border:1px solid #a88"><div class="sh" style="height:100%;width:100%;background:#c33"></div></div>
      <div class="sr" style="position:absolute;left:12px;top:26px;color:#ffd27a;font:700 12px sans-serif"></div>
      <div class="sb" style="position:absolute;left:50%;top:10px;transform:translateX(-50%);color:#fff;font:600 11px sans-serif;text-align:center"></div>
      <button class="sa" style="position:absolute;right:24px;bottom:24px;width:64px;height:64px;border-radius:50%;background:#2b3550;color:#fff;border:2px solid #e7b85a">ATK</button>
      <button class="sk" style="position:absolute;right:100px;bottom:30px;width:48px;height:48px;border-radius:50%;background:#3a1a14;color:#fff;border:2px solid #ff5a2a">R</button>`;
    root.querySelector('.sa').onpointerdown = () => onAttack?.();
    root.querySelector('.sk').onpointerdown = () => onSkill?.('rupture');
    const css = { normal: '#fff', crit: '#ffd27a', magic: '#ff8a5a', heal: '#58e08a', miss: '#aaa', evade: '#aaa' };
    return {
      setHp(c, m) { root.querySelector('.sh').style.width = (100 * c / m) + '%'; },
      setRunes(n) { root.querySelector('.sr').textContent = 'Runes ' + '◆'.repeat(n) + '◇'.repeat(5 - n); },
      setCooldown(id, left) { root.querySelector('.sk').textContent = left > 0 ? left.toFixed(1) : 'R'; },
      damage(x, y, v, kind = 'normal') {
        const d = document.createElement('div');
        d.textContent = typeof v === 'number' ? Math.round(v) : v;
        d.style.cssText = `position:absolute;left:${x}px;top:${y}px;transform:translate(-50%,-50%);color:${css[kind] || '#fff'};font:800 ${kind === 'crit' ? 22 : 16}px sans-serif;text-shadow:0 1px 2px #000;transition:all .8s ease-out;pointer-events:none`;
        root.appendChild(d);
        requestAnimationFrame(() => { d.style.top = (y - 40) + 'px'; d.style.opacity = '0'; });
        setTimeout(() => d.remove(), 900);
      },
      toast() {}, setBoss(n, p) { root.querySelector('.sb').textContent = `${n} ${Math.round(p * 100)}%`; }, hideBoss() { root.querySelector('.sb').textContent = ''; },
    };
  },
};

// ---------- Module loading: real module by dynamic import, stand-in on error ----------
const modules = {};
async function load(name, path, make, stand) {
  if (!stubs.has(name)) {
    try {
      const m = await import(path);
      const r = await make(m);
      if (!r) throw new Error('factory returned nothing');
      modules[name] = 'real';
      return r;
    } catch (e) {
      console.warn(`[poc] ${name}: real module unavailable, using the stand-in.`, e?.message || e);
    }
  }
  modules[name] = 'stand-in';
  return stand();
}

const env = await load('env', './env.js', (m) => m.createEnvironment({ scene, renderer, quality }), () => Stand.env({ scene, renderer, quality }));
const [hero, monster] = await Promise.all([
  load('hero', './hero.js', (m) => m.createHero({ scene, renderer }), () => Stand.hero({ scene })),
  load('monster', './monster.js', (m) => m.createMonster({ scene }), () => Stand.monster({ scene })),
]);
for (const o of [hero.root, monster.root]) if (!o.parent) scene.add(o);
const fx = await load('fx', './fx.js', (m) => m.createFx({ scene, camera, renderer }), () => Stand.fx());

const input = createInput({
  canvas: renderer.domElement,
  onAttack: () => ready && game.attackPress(),
  onSkill: (id) => ready && game.skillPress(id),
  onZoom: (f) => ready && views.zoom(f),
});
// hud.js adds its own hud.css. Its joystick reports y screen-down; input wants y up.
const hud = await load('hud', './hud/hud.js', (m) =>
  m.createHud(hudRoot, { onAttack: () => ready && game.attackPress(), onSkill: (id) => ready && game.skillPress(id), onMove: (x, y) => input.setStick(x, -y) }),
() => Stand.hud(hudRoot, { onAttack: () => ready && game.attackPress(), onSkill: (id) => ready && game.skillPress(id) }));

if (env.sun && quality === 'low') env.sun.castShadow = false;
// Only Rune Rupture has gameplay in the PoC; the other HUD skills show as not available.
for (const id of ['runeforge', 'frenzy', 'mend', 'blink']) hud.setSkillAvailable?.(id, false);
rig.fitHero(hero.height || 1.5);
// QA fix: a module that falls back to its stand-in must be visible, not silent.
{
  const fell = Object.entries(modules).filter(([n, v]) => v === 'stand-in' && !stubs.has(n)).map(([n]) => n);
  if (fell.length) {
    const b = document.createElement('div');
    b.textContent = 'STAND-IN: ' + fell.join(', ') + ' (load failed, reload)';
    b.style.cssText = 'position:absolute;left:50%;bottom:6px;transform:translateX(-50%);z-index:50;padding:3px 10px;border-radius:4px;background:#b3122e;color:#fff;font:700 12px sans-serif;pointer-events:none';
    stage.appendChild(b);
  }
}

// ---------- Game ----------
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tmpA = V(), tmpB = V(), fwd = V(), right = V(), mv = { x: 0, y: 0 };
const HERO_SPEED = 5.5, MON_SPEED = 2.4, HERO_R = 0.35;
const COMBO_DMG = [62, 54, 96], COMBO_WINDOW = 0.6, HIT_FRAC = 0.4, CRIT = 0.3;
const RUP = { cd: 6, range: 3.2, half: THREE.MathUtils.degToRad(70) };
const MON = { every: 1.6, tele: 0.5, maxHp: 900, name: monster.displayName || 'Puffcap' };

const H = { hp: 1000, max: 1000, runes: 2, cd: 0, state: 'free', t: 0, dur: 0, hitAt: 0, hit: false, combo: 0, queued: false, window: 0, next: 0, anim: '', yaw: 0 };
const M = { hp: MON.maxHp, state: 'chase', t: 0, dur: 0, hitAt: 0.5, cd: 1.2, hit: false, respawn: 0, anim: '', yaw: 0 };
let mode = 'gameplay';
let hitStop = 0;                  // seconds of hit-stop left
let scriptMove = null;            // showcase move vector (world XZ)

function heroLoop(name) { if (H.anim !== name) { H.anim = name; hero.play(name, { loop: true, fade: 0.15 }); } }
function heroOnce(name, o) { H.anim = name; return hero.play(name, { loop: false, fade: 0.08, ...o }); }
function monLoop(name) { if (M.anim !== name) { M.anim = name; monster.play(name, { loop: true, fade: 0.2 }); } }
function monOnce(name, o) { M.anim = name; return monster.play(name, { loop: false, fade: 0.1, ...o }); }

function ground(o) { o.position.y = env.heightAt(o.position.x, o.position.z); }
function turn(cur, goal, k) { let d = goal - cur; d = Math.atan2(Math.sin(d), Math.cos(d)); return cur + d * k; }
function flatDist(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
function angleTo(from, yaw, to) {
  const a = Math.atan2(to.x - from.x, to.z - from.z);
  return Math.abs(Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw)));
}
function facePoint(p) { H.yaw = Math.atan2(p.x - hero.root.position.x, p.z - hero.root.position.z); hero.root.rotation.y = H.yaw; }

const scr = V();
function toScreen(p) { scr.copy(p).project(camera); return { x: (scr.x + 1) / 2 * view.w, y: (1 - scr.y) / 2 * view.h }; }
function monHead() { return tmpB.copy(monster.root.position).setY(monster.root.position.y + (monster.height || 1.5) * 1.02); }

function setRunes(n) { H.runes = n; hud.setRunes(n); hud.setSkillAvailable?.('rupture', n >= 1); }
function addRune() { if (H.runes < 5) setRunes(H.runes + 1); }

function damageMonster(base, kind0, forced) {
  if (M.state === 'dead') return;
  const crit = forced?.crit ?? Math.random() < CRIT;
  let dmg = forced?.dmg ?? Math.round(base * (0.9 + Math.random() * 0.2) * (crit ? 1.75 : 1));
  M.hp = Math.max(0, M.hp - dmg);
  const s = toScreen(monHead());
  // Keep the number (it rises ~70 px) below the HUD's top band (HP, boss bar, buttons end at ~55 px).
  hud.damage(s.x, Math.max(s.y, view.h * 0.3), dmg, crit ? 'crit' : kind0);
  hitStop = crit ? 0.07 : 0.045;   // QA fix: short hit-stop on contact (hero and monster animation and logic pause; FX keep running)
  const ip = tmpA.copy(monster.root.position).setY(monster.root.position.y + (monster.height || 1.5) * 0.5);
  fx.impact(ip, { crit });
  fx.shake(crit ? 0.5 : 0.2);
  if (crit) addRune();
  hud.setBoss?.(MON.name, M.hp / MON.maxHp);
  if (M.hp <= 0) {
    M.state = 'dead'; M.t = 0; M.respawn = 3; monOnce('death'); telegraph.visible = false;
  } else if (M.state !== 'attack') { M.state = 'stagger'; M.t = 0; M.dur = Math.min(0.45, monOnce('hit')); }
}

function startAttack(i) {
  H.state = 'attack'; H.combo = i; H.t = 0; H.hit = false; H.queued = false;
  if (M.state !== 'dead' && flatDist(hero.root.position, monster.root.position) < 4.5) facePoint(monster.root.position);
  H.dur = heroOnce('attack' + (i + 1)); H.hitAt = H.dur * HIT_FRAC;
  fx.slash(hero.root, i);
  fx.trail(true, (o) => hero.weaponTipWorld(o), (o) => hero.weaponBaseWorld(o));
}
function endAttack() { fx.trail(false); }

const game = {
  hero, monster,
  attackPress() {
    if (!(mode === 'gameplay' || mode === 'showcase')) return;
    if (H.state === 'attack') { if (H.t > H.hitAt * 0.5 && H.combo < 2) H.queued = true; return; }
    if (H.state !== 'free') return;
    startAttack(H.window > 0 && H.next < 3 ? H.next : 0);
  },
  skillPress(id) {
    if (id !== 'rupture' || !(mode === 'gameplay' || mode === 'showcase')) return;
    if (H.cd > 0 || H.runes < 1) { if (H.runes < 1) hud.toast?.('Need a Rune', 'common'); return; }
    if (H.state === 'attack') { if (!H.hit) return; endAttack(); }
    else if (H.state !== 'free') return;
    setRunes(H.runes - 1); H.cd = RUP.cd;
    if (M.state !== 'dead' && flatDist(hero.root.position, monster.root.position) < 7) facePoint(monster.root.position);
    H.state = 'cast'; H.t = 0; H.dur = heroOnce('cast');
    const origin = hero.root.position.clone();
    const dir = V(Math.sin(H.yaw), 0, Math.cos(H.yaw));
    const yaw = H.yaw;
    fx.rupture(origin, dir, () => {
      if (M.state === 'dead') return;
      const d = flatDist(origin, monster.root.position) - (monster.radius || 0.6);
      if (d <= RUP.range && angleTo(origin, yaw, monster.root.position) <= RUP.half) damageMonster(190, 'magic', showcase.rupture());
    });
  },
  poseHero() {
    endAttack(); H.state = 'free'; H.window = 0;
    hero.root.position.copy(env.spawn.hero); ground(hero.root);
    H.yaw = 0; hero.root.rotation.y = 0; H.anim = ''; heroLoop('idle');
  },
  setMode(v) {
    mode = v;
    const play = v === 'gameplay' || v === 'showcase';
    input.enabled = v === 'gameplay';
    hudRoot.classList.toggle('hidden', !play);
    monster.root.visible = play;
    telegraph.visible = false;
    if (v === 'showcase') showcase.reset();
    if (play && M.state === 'dead') respawnMonster();
  },
};

// Monster telegraph: a ground sector that fills until the monster's hit moment (its 0.5 s wind-up).
const telegraph = new THREE.Group();
{
  // QA fix: crimson with a soft radial gradient (strong at the edge), not a flat orange wedge that muddies on green.
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const cx = cv.getContext('2d'), gr = cx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,0.15)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,1)');
  cx.fillStyle = gr; cx.fillRect(0, 0, 64, 64);
  const grad = new THREE.CanvasTexture(cv);
  const mat = (o, map) => new THREE.MeshBasicMaterial({ color: 0xff1a3a, map, transparent: true, opacity: o, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: false });
  const half = THREE.MathUtils.degToRad(50), a0 = -Math.PI / 2 - half;
  const geo = new THREE.CircleGeometry(1, 32, a0, half * 2);
  const base = new THREE.Mesh(geo, mat(0.22, grad));
  const fill = new THREE.Mesh(geo, mat(0.5, grad)); fill.name = 'fill';
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 32, 1, a0, half * 2), mat(0.95));
  for (const o of [base, fill, rim]) { o.rotation.x = -Math.PI / 2; o.renderOrder = 2; telegraph.add(o); }
  telegraph.visible = false; scene.add(telegraph);
}
const monReach = () => (monster.radius || 0.7) + 0.75;

function respawnMonster() {
  M.hp = MON.maxHp; M.state = 'chase'; M.cd = 1.2; M.anim = '';
  monster.root.position.copy(env.spawn.monster); ground(monster.root);
  monster.root.visible = mode === 'gameplay' || mode === 'showcase';
  monLoop('idle');
  hud.setBoss?.(MON.name, 1);
}

function updateHero(dt) {
  H.cd = Math.max(0, H.cd - dt);
  if (H.window > 0) H.window -= dt;
  const p = hero.root.position;
  // Movement intent in world XZ.
  let wx = 0, wz = 0;
  if (scriptMove) { wx = scriptMove.x; wz = scriptMove.z; }
  else {
    input.move(mv); rig.groundBasis(fwd, right);
    wx = right.x * mv.x + fwd.x * mv.y; wz = right.z * mv.x + fwd.z * mv.y;
  }
  const amt = Math.hypot(wx, wz);
  H.t += dt;
  if (H.state === 'attack') {
    if (!H.hit && H.t >= H.hitAt) {
      H.hit = true;
      if (M.state !== 'dead') {
        const d = flatDist(p, monster.root.position) - (monster.radius || 0.6);
        if (d <= 1.7 && angleTo(p, H.yaw, monster.root.position) <= THREE.MathUtils.degToRad(65)) damageMonster(COMBO_DMG[H.combo], 'normal', showcase.combo(H.combo));
      }
    }
    if (H.queued && H.hit && H.t >= H.dur * 0.72) { startAttack(H.combo + 1); }
    else if (H.t >= H.dur) { endAttack(); H.state = 'free'; H.next = H.combo + 1; H.window = H.combo < 2 ? COMBO_WINDOW : 0; H.anim = ''; }
  } else if (H.state === 'cast' || H.state === 'hurt') {
    if (H.t >= H.dur) { H.state = 'free'; H.anim = ''; }
  }
  if (H.state === 'free') {
    if (amt > 0.08) {
      const s = Math.min(1, amt);
      p.x += (wx / amt) * HERO_SPEED * s * dt; p.z += (wz / amt) * HERO_SPEED * s * dt;
      H.yaw = turn(H.yaw, Math.atan2(wx, wz), 1 - Math.exp(-dt * 16));
      heroLoop(s < 0.5 ? 'walk' : 'run');
    } else heroLoop('idle');
  }
  hero.root.rotation.y = H.yaw;
  // Keep out of the monster and inside the arena.
  if (M.state !== 'dead' && monster.root.visible) {
    const min = HERO_R + (monster.radius || 0.6), d = flatDist(p, monster.root.position);
    if (d < min && d > 1e-4) { const k = (min - d) / d; p.x += (p.x - monster.root.position.x) * k; p.z += (p.z - monster.root.position.z) * k; }
  }
  const c = env.arenaCenter, R = 10, dc = Math.hypot(p.x - c.x, p.z - c.z);
  if (dc > R) { p.x = c.x + (p.x - c.x) * R / dc; p.z = c.z + (p.z - c.z) * R / dc; }
  ground(hero.root);
}

function updateMonster(dt) {
  const m = monster.root.position, p = hero.root.position;
  M.t += dt; M.cd -= dt;
  if (M.state === 'dead') {
    M.respawn -= dt;
    if (M.respawn <= 0) respawnMonster();
    return;
  }
  const want = Math.atan2(p.x - m.x, p.z - m.z);
  const dist = flatDist(m, p);
  if (M.state === 'stagger') { if (M.t >= M.dur) { M.state = 'chase'; M.anim = ''; } }
  else if (M.state === 'attack') {
    const k = Math.min(1, M.t / M.hitAt);
    telegraph.getObjectByName('fill').scale.setScalar(Math.max(0.02, k));
    if (!M.hit && M.t >= M.hitAt) {
      M.hit = true; telegraph.visible = false;
      if (dist <= monReach() + HERO_R + 0.25 && angleTo(m, M.yaw, p) <= THREE.MathUtils.degToRad(60)) hurtHero(Math.round(38 + Math.random() * 18));
    }
    if (M.t >= M.dur) { M.state = 'chase'; M.anim = ''; }
  } else {
    M.yaw = turn(M.yaw, want, 1 - Math.exp(-dt * 8));
    if (dist > monReach() + HERO_R - 0.1) {
      const s = MON_SPEED * dt;
      m.x += Math.sin(M.yaw) * s; m.z += Math.cos(M.yaw) * s;
      monLoop('walk');
    } else {
      monLoop('idle');
      if (M.cd <= 0) {
        M.state = 'attack'; M.t = 0; M.hit = false; M.cd = MON.every; M.yaw = want;
        M.hitAt = monster.attackHitTime || MON.tele;
        const d = monOnce('attack');
        M.dur = Math.max(M.hitAt + 0.2, Math.min(d, MON.every - 0.1));
        telegraph.position.set(m.x, m.y + 0.03, m.z); telegraph.rotation.y = M.yaw;
        telegraph.scale.setScalar(monReach() + 0.2); telegraph.visible = true;
      }
    }
  }
  monster.root.rotation.y = M.yaw;
  ground(monster.root);
}

function hurtHero(dmg) {
  H.hp -= dmg;
  if (H.hp <= 0) { H.hp = H.max; const s = toScreen(tmpA.copy(hero.root.position).setY(hero.root.position.y + (hero.height || 1.5))); hud.damage(s.x, s.y, H.max, 'heal'); }
  hud.setHp(H.hp, H.max);
  fx.shake(0.25);
  if (H.state === 'free') { H.state = 'hurt'; H.t = 0; H.dur = Math.min(0.4, heroOnce('hit')); }
}

// Showcase: walk in, 3-hit combo, Rune Rupture, kill, loop. Damage is scripted so the Rupture kills.
const showcase = {
  on: false, step: 'walk', t: 0,
  reset() {
    this.on = true; this.step = 'walk'; this.t = 0;
    respawnMonster(); M.cd = 99;
    const s = env.spawn.monster, h = env.spawn.hero;
    // Walk in from the left and a little toward the camera: the monster stays up-right of the hero, clear of the skill buttons (lower right).
    const dir = tmpA.set(-1, 0, 0.45).normalize();
    hero.root.position.set(s.x + dir.x * 6.5, 0, s.z + dir.z * 6.5); ground(hero.root);
    H.yaw = Math.atan2(-dir.x, -dir.z); H.state = 'free'; H.cd = 0; H.anim = '';
    setRunes(Math.max(H.runes, 1)); hud.setCooldown?.('rupture', 0, RUP.cd); H.hp = H.max; hud.setHp(H.hp, H.max);
    rig.snap(hero.root.position);
  },
  combo(i) { return this.on ? { dmg: Math.round(MON.maxHp * [0.16, 0.14, 0.22][i]), crit: i === 2 } : undefined; },
  rupture() { return this.on ? { dmg: M.hp, crit: true } : undefined; },
  update(dt) {
    if (!this.on) return;
    this.t += dt; scriptMove = null;
    const d = flatDist(hero.root.position, monster.root.position);
    if (this.step === 'walk') {
      if (d > 2.0) scriptMove = tmpA.set(monster.root.position.x - hero.root.position.x, 0, monster.root.position.z - hero.root.position.z).normalize();
      else { this.step = 'combo'; this.t = 0; M.cd = 0.9; H.combo = 0; }
    } else if (this.step === 'combo') {
      if (H.combo === 2 && H.state !== 'attack') { this.step = 'rupture'; this.t = 0; }
      else if (this.t > 0.05 && (H.state === 'free' || (H.state === 'attack' && H.hit))) game.attackPress();
    } else if (this.step === 'rupture') {
      if (this.t > 0.15 && H.state !== 'cast') game.skillPress('rupture');
      if (M.state === 'dead') { this.step = 'dead'; this.t = 0; }
      if (this.t > 3) { this.reset(); }
    } else if (this.step === 'dead') {
      if (this.t > 3.4) this.reset();
    }
  },
};

// ---------- Views, perf, loop ----------
const perf = createPerf(renderer, stage, Q.has('perf'));
respawnMonster();
hero.root.position.copy(env.spawn.hero); ground(hero.root);
H.yaw = Math.atan2(env.spawn.monster.x - env.spawn.hero.x, env.spawn.monster.z - env.spawn.hero.z); hero.root.rotation.y = H.yaw;
heroLoop('idle');
hud.setHp(H.hp, H.max); setRunes(H.runes); hud.setCooldown?.('rupture', 0, RUP.cd);
views = createViews({ host: stage, canvas: renderer.domElement, camera, rig, game, clean, initial: Q.get('view') || 'gameplay' });

// Compile every material for the HDR render target (the composer path) before the first frame: avoids a multi-second first-frame stall.
try {
  if (composer) renderer.setRenderTarget(composer.renderTarget1);
  await renderer.compileAsync(scene, camera);
} catch (e) { console.warn('[poc] compileAsync failed', e?.message || e); }
renderer.setRenderTarget(null);

const clock = new THREE.Clock();
let lastCd = -1, elapsed = 0, lastLock = null;
function frame() {
  const dt = Math.min(clock.getDelta(), 1 / 20);
  elapsed += dt;
  perf.begin();
  const play = mode === 'gameplay' || mode === 'showcase';
  if (mode === 'showcase') showcase.update(dt); else { showcase.on = false; scriptMove = null; }
  let adt = dt;
  if (hitStop > 0) { hitStop -= dt; adt = dt * 0.05; }
  if (play) { updateHero(adt); updateMonster(adt); }
  if (H.cd !== lastCd && (Math.abs(H.cd - lastCd) > 0.05 || H.cd === 0)) { lastCd = H.cd; hud.setCooldown?.('rupture', H.cd, RUP.cd); }
  env.update?.(dt, elapsed);
  hero.update(adt);
  monster.update(adt);
  views.update(dt);   // camera follow first: fx.update applies the shake with camera.setViewOffset
  fx.update(dt);
  if (ready) { const lock = (mode === 'gameplay' || mode === 'showcase') && M.state !== 'dead' && flatDist(hero.root.position, monster.root.position) < 7; if (lock !== lastLock) { lastLock = lock; hud.setLock?.(lock); } }
  if (composer) composer.render(dt); else renderer.render(scene, camera);
  perf.end();
}
renderer.setAnimationLoop(frame);
document.getElementById('loading')?.remove();
ready = true;

window.__poc = { ready: true, modules, quality, perf, views, game, H, M, renderer, scene, camera, rig, bloom, composer };
console.info('[poc] modules', JSON.stringify(modules));
