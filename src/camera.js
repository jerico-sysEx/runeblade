// Game camera: fixed 45° pitch (Jerico 2026-12-09), zoom only changes the distance.
// t: 0 = far (hero ~15% of view height), 1 = close (hero ~40%). Pinch / wheel / ui buttons call setZoom.
import * as THREE from 'three';
import { CAMERA, HERO } from './config.js';

export function createCamera(game, canvas) {
  const cam = game.camera;
  let t = game.progress?.zoom ?? CAMERA.defaultT;
  const look = new THREE.Vector3(), want = new THREE.Vector3();

  const dist = () => {
    const share = THREE.MathUtils.lerp(CAMERA.heroShareFar, CAMERA.heroShareNear, t);
    return HERO.height / (share * 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
  };
  // Near the world-edge hills the camera (always south of the hero) would sit inside the ground.
  // Keep the 45° pitch and shorten the distance until the hero-to-camera line clears the ground by 1.5 m.
  let curD = 0;
  const clearDist = (sp, cp, d) => {
    const hAt = game.world?.heightAt; if (!hAt) return d;
    for (let k = 0; k < 14 && d > 4; k++) {
      let ok = true;
      for (let s = 0.25; s <= 1.001; s += 0.125) if (look.y + sp * d * s < hAt(look.x, look.z + cp * d * s) + 1.5) { ok = false; break; }
      if (ok) break;
      d *= 0.88;
    }
    return Math.max(d, 4);
  };
  const ctl = {
    get t() { return t; },
    setZoom(v) { t = THREE.MathUtils.clamp(v, 0, 1); game.progress?.setZoom(t); },
    zoomBy(d) { ctl.setZoom(t + d); },
    // follow the hero smoothly; snap = true on the first frame / after respawn
    update(dt, snap = false) {
      const h = game.hero?.pos; if (!h) return;
      want.set(h.x, h.y + HERO.height * 0.45, h.z);
      if (snap) look.copy(want); else look.lerp(want, 1 - Math.exp(-dt * 8));
      const p = THREE.MathUtils.degToRad(CAMERA.pitch), d = clearDist(Math.sin(p), Math.cos(p), dist());
      curD = snap || !curD ? d : d < curD ? d : curD + (d - curD) * (1 - Math.exp(-dt * 3)); // pull in at once, ease back out
      cam.position.set(look.x, look.y + Math.sin(p) * curD, look.z + Math.cos(p) * curD);
      cam.lookAt(look);
    },
  };
  canvas.addEventListener('wheel', e => { e.preventDefault(); ctl.zoomBy(-Math.sign(e.deltaY) * 0.06); }, { passive: false });
  let pinch0 = 0, t0 = 0;
  const pd = ts => Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY);
  canvas.addEventListener('touchstart', e => { if (e.touches.length === 2) { pinch0 = pd(e.touches); t0 = t; } }, { passive: true });
  canvas.addEventListener('touchmove', e => { if (e.touches.length === 2 && pinch0) { e.preventDefault(); ctl.setZoom(t0 + (pd(e.touches) / pinch0 - 1) * 0.8); } }, { passive: false });
  canvas.addEventListener('touchend', e => { if (e.touches.length < 2) pinch0 = 0; });
  return ctl;
}
