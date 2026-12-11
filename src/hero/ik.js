// Left-arm two-bone IK (readiness step 6): the end bone (handslot.l, the grip centre) is pulled to the weapon's offhand point.
// Runs after the mixer and the hand poses. The wrist and hand keep their animated local rotations; the elbow keeps its animated bend side.
// The target is one point, or a handle SEGMENT (two points): the point of the segment that the arm can reach (within HP.ik.reachMax x the arm length of the shoulder)
// and that is closest to the animated hand; never a point off the segment. When no point of it is reachable, the weight fades to 0 between reachMax and
// HP.ik.loseAt x the arm length (the hand is released: the clip's own left hand stays). The weight also fades over HP.ik.blend with the action.
import * as THREE from 'three';
import { solveTwoBone } from './ik-math.js';
import { reachFade } from './rules.js';
import { findNode } from './nodes.js';

const V = v => new THREE.Vector3(v[0], v[1], v[2]);
export function createOffhandIk({ root, body, chain, HP }) {
  const upper = findNode(body, chain.upper), lower = findNode(body, chain.lower), end = findNode(body, chain.end);
  if (!upper || !lower || !end) return null;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), T = new THREE.Vector3(), T0 = new THREE.Vector3(), T1 = new THREE.Vector3(), P = new THREE.Vector3();
  const Qu = new THREE.Quaternion(), Ql = new THREE.Quaternion(), Qp = new THREE.Quaternion(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), nu = new THREE.Quaternion(), nl = new THREE.Quaternion();
  let w = 0;
  const ik = {
    info: { weight: 0, before: null, after: null, margin: null, along: null }, // metres in the world: |target - end bone| before / after the solve (null: no target); margin = nearest reachable distance / allowed reach (<= 1 reachable); along = 0..1 on a segment
    update(dt, wanted, targets) {
      const info = ik.info; info.before = info.after = info.margin = info.along = null;
      const tg = targets ? [].concat(targets) : [], target = tg.length > 0;
      root.updateMatrixWorld(true);
      upper.getWorldPosition(A); lower.getWorldPosition(B); end.getWorldPosition(C);
      let want = wanted && target ? 1 : 0;
      if (target) {
        const lim = (A.distanceTo(B) + B.distanceTo(C)) * HP.ik.reachMax; let near;
        tg[0].getWorldPosition(T0);
        if (tg.length > 1) { // segment: the reachable point nearest the animated hand; else the point nearest the shoulder
          tg[1].getWorldPosition(T1); let best = Infinity, nearAt = 0; near = Infinity; const N = 24;
          for (let i = 0; i <= N; i++) {
            P.lerpVectors(T0, T1, i / N); const da = P.distanceTo(A), dc = P.distanceTo(C);
            if (da < near) { near = da; nearAt = i / N; }
            if (da <= lim && dc < best) { best = dc; T.copy(P); info.along = i / N; }
          }
          if (best === Infinity) { T.lerpVectors(T0, T1, nearAt); info.along = nearAt; } else near = Math.min(near, lim);
        } else { T.copy(T0); near = T.distanceTo(A); }
        info.before = T.distanceTo(C); info.margin = near / lim;
        want *= reachFade(near, lim, HP.ik.loseAt);
      }
      w += Math.max(-dt / HP.ik.blend, Math.min(dt / HP.ik.blend, want - w)); info.weight = w;
      const k = w * w * (3 - 2 * w);
      if (k < 1e-3 || !target) { info.after = info.before; return; }
      const s = solveTwoBone([A.x, A.y, A.z], [B.x, B.y, B.z], [C.x, C.y, C.z], [T.x, T.y, T.z], { reachMax: HP.ik.reachMax });
      const E = V(s.elbow), tip = V(s.tip);
      const qa = upper.quaternion.clone(), qb = lower.quaternion.clone();
      upper.getWorldQuaternion(Qu); lower.getWorldQuaternion(Ql); upper.parent.getWorldQuaternion(Qp);
      q1.setFromUnitVectors(B.clone().sub(A).normalize(), E.clone().sub(A).normalize());
      nu.copy(q1).multiply(Qu);
      const C1 = C.clone().sub(A).applyQuaternion(q1).add(A);
      q2.setFromUnitVectors(C1.sub(E).normalize(), tip.clone().sub(E).normalize());
      nl.copy(q2).multiply(q1).multiply(Ql);
      const lu = Qp.invert().multiply(nu), ll = nu.invert().multiply(nl); // local = parent world ^-1 * world
      upper.quaternion.copy(qa).slerp(lu, k); lower.quaternion.copy(qb).slerp(ll, k);
      upper.updateMatrixWorld(true);
      end.getWorldPosition(C); info.after = T.distanceTo(C);
    },
  };
  return ik;
}
