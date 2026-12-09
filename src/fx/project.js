// World position -> pixel position in game.layer.
import * as THREE from 'three';
import { game } from '../game.js';

const v = new THREE.Vector3();
export function toScreen(p) {
  v.copy(p).project(game.camera);
  const w = game.layer.clientWidth, h = game.layer.clientHeight;
  return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, visible: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
}
