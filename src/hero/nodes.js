// Node lookup helpers of the hero layer.
import * as THREE from 'three';

// three's GLTFLoader strips . : / [ ] from node names ('handslot.r' is loaded as 'handslotr').
export function findNode(root, name) {
  const k = THREE.PropertyBinding.sanitizeNodeName(name); let hit = null;
  root.traverse(o => { if (!hit && (o.name === name || o.name === k)) hit = o; });
  return hit;
}
export const firstMesh = o => { let m = null; o.traverse(x => { if (!m && x.isMesh && !x.userData.isOutline) m = x; }); return m; };
