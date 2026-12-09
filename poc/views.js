// Views: gameplay (default), close-up orbit, front / side / back, showcase (scripted loop), compare (opens compare.html).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const VIEWS = ['gameplay', 'top', 'close', 'front', 'side', 'back', 'showcase', 'compare'];
const FOLLOW = new Set(['gameplay', 'top', 'showcase']);
const LABEL = { gameplay: 'Gameplay', top: 'Gameplay (top-down 35°)', close: 'Close-up orbit', front: 'Front', side: 'Side', back: 'Back', showcase: 'Showcase', compare: 'Compare ↗' };

export function createViews({ host, canvas, camera, rig, game, clean, initial = 'gameplay' }) {
  let mode = null;
  let orbit = null;
  const tmp = new THREE.Vector3();

  // Menu
  const menu = document.createElement('div');
  menu.id = 'viewmenu';
  menu.innerHTML = `<button class="toggle">View ▾</button><ul>${VIEWS.map((v) => `<li data-v="${v}">${LABEL[v]}</li>`).join('')}</ul>`;
  if (!clean) host.appendChild(menu);
  menu.querySelector('.toggle').addEventListener('click', () => menu.classList.toggle('open'));
  menu.querySelectorAll('li').forEach((li) => li.addEventListener('click', () => { menu.classList.remove('open'); set(li.dataset.v); }));

  function heroFocus(out) {
    const h = game.hero.height || 1.5;
    return out.copy(game.hero.root.position).setY(game.hero.root.position.y + h * 0.5);
  }

  function inspectFov() { camera.fov = 32; camera.updateProjectionMatrix(); }

  function fixedShot(dir) {
    // Hero idle at the arena centre facing +Z; camera at chest height on the given side, hero ~72 % of the view height.
    game.poseHero();
    const h = game.hero.height || 1.5;
    const d = h / (0.72 * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    const c = heroFocus(tmp);
    camera.position.set(c.x + dir.x * d, c.y + h * 0.05, c.z + dir.z * d);
    camera.lookAt(c.x, c.y, c.z);
  }

  function set(v) {
    if (!VIEWS.includes(v)) v = 'gameplay';
    if (v === 'compare') { location.href = './compare.html'; return; }
    if (orbit) { orbit.dispose(); orbit = null; }
    mode = v;
    menu.querySelectorAll('li').forEach((li) => li.classList.toggle('on', li.dataset.v === v));
    const u = new URL(location.href); u.searchParams.set('view', v); history.replaceState(null, '', u);
    game.setMode(v === 'top' ? 'gameplay' : v);
    if (FOLLOW.has(v)) { rig.setProfile(v === 'top' ? 'top' : 'low'); rig.snap(game.hero.root.position); return; }
    inspectFov();
    if (v === 'close') {
      game.poseHero();
      orbit = new OrbitControls(camera, canvas);
      orbit.enableDamping = true; orbit.dampingFactor = 0.1; orbit.enablePan = false;
      const h = game.hero.height || 1.5;
      orbit.minDistance = h * 0.9; orbit.maxDistance = h * 4;
      orbit.maxPolarAngle = THREE.MathUtils.degToRad(100);
      heroFocus(orbit.target);
      orbit.target.y = game.hero.root.position.y + h * 0.5;
      // Start three-quarter front.
      camera.position.copy(orbit.target).add(new THREE.Vector3(h * 1.15, h * 0.3, h * 2.2));
      orbit.update();
      return;
    }
    fixedShot({ front: new THREE.Vector3(0, 0, 1), side: new THREE.Vector3(1, 0, 0), back: new THREE.Vector3(0, 0, -1) }[v]);
  }

  set(initial);

  return {
    get mode() { return mode; },
    set,
    update(dt) {
      if (FOLLOW.has(mode)) rig.update(dt, game.hero.root.position);
      else if (orbit) orbit.update();
    },
    // Wheel / pinch zoom only applies to the follow camera (orbit has its own).
    zoom(f) { if (FOLLOW.has(mode)) rig.zoomBy(f); },
  };
}
