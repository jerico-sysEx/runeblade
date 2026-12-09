// Follow camera with two profiles, damped follow and a small zoom range.
//   low (default, art director 2026-12-09): pitch 25°, FOV 41°. QA fix 2026-12-09: 12.75 m -> 6.5 m so the hero is ~95 CSS px tall, not ~50.
//   top (ART.md original): pitch 35°, FOV 32°, distance fitted so the hero is ~140 px tall.
import * as THREE from 'three';

export const PROFILES = {
  low: { pitch: 25, fov: 41, dist: 6.5 },
  top: { pitch: 35, fov: 32, heroPx: 140 },
};

export function createFollowCamera({ aspect = 844 / 390, viewHeightPx = 390, heroHeight = 1.5, yaw = 0, profile = 'low' } = {}) {
  const camera = new THREE.PerspectiveCamera(PROFILES.low.fov, aspect, 0.1, 300);
  const target = new THREE.Vector3();
  const goal = new THREE.Vector3();
  let zoom = 1;
  const ZMIN = 0.75, ZMAX = 1.35;
  let pitch = 0, baseDist = 7, lookUp = 0.7, heroH = heroHeight, name = profile;

  function apply() {
    const p = PROFILES[name];
    pitch = THREE.MathUtils.degToRad(p.pitch);
    if (camera.fov !== p.fov) { camera.fov = p.fov; camera.updateProjectionMatrix(); }
    if (p.dist) baseDist = p.dist;
    else {
      // Projected height ≈ h·cos(pitch) of a view height 2·d·tan(fov/2) that maps to viewHeightPx.
      const halfTan = Math.tan(THREE.MathUtils.degToRad(p.fov / 2));
      baseDist = (heroH * Math.cos(pitch) * viewHeightPx) / (p.heroPx * 2 * halfTan);
    }
    lookUp = heroH * 0.6;   // hero a little below the centre: the HUD fills the top band
  }
  apply();

  function place(t) {
    const d = baseDist * zoom;
    camera.position.set(
      t.x + Math.sin(yaw) * Math.cos(pitch) * d,
      t.y + lookUp + Math.sin(pitch) * d,
      t.z + Math.cos(yaw) * Math.cos(pitch) * d);
    camera.lookAt(t.x, t.y + lookUp, t.z);
  }

  return {
    camera,
    fitHero(h) { heroH = h; apply(); },
    setProfile(n) { if (!PROFILES[n]) return; if (n !== name) zoom = 1; name = n; apply(); },
    get profile() { return name; },
    get yaw() { return yaw; },
    set yaw(v) { yaw = v; },
    get zoom() { return zoom; },
    setZoom(z) { zoom = THREE.MathUtils.clamp(z, ZMIN, ZMAX); },
    zoomBy(f) { this.setZoom(zoom * f); },
    snap(pos) { target.copy(pos); place(target); },
    update(dt, pos) {
      goal.copy(pos);
      target.lerp(goal, 1 - Math.exp(-dt * 7));
      place(target);
    },
    // Screen-space basis on the ground: forward = up the screen.
    groundBasis(outFwd, outRight) {
      outFwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      outRight.set(Math.cos(yaw), 0, -Math.sin(yaw));
    },
  };
}
