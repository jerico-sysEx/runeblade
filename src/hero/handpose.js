// Runtime hand poses (readiness step 6). The HandPose_Grip / _Relaxed / _Open clips of the 49-joint rig are one frame of absolute local quaternions
// on the 8 finger joints. They are sampled once here (never played). Each frame, after the mixer, every hand is blended toward the pose its state asks
// for (handStates in rules.js) over HP.blend seconds, and only the finger joints are written. A model with no finger joints or no pose clips gets null.
import * as THREE from 'three';
import { findNode } from './nodes.js';

export function createHandPoses({ body, animations, HP }) {
  const clean = THREE.PropertyBinding.sanitizeNodeName, poses = {};
  for (const [state, clipName] of Object.entries(HP.clips)) {
    const clip = animations.find(c => c.name === clipName); if (!clip) return null;
    const q = poses[state] = {};
    for (const tr of clip.tracks) if (tr.name.endsWith('.quaternion')) q[tr.name.slice(0, -11)] = new THREE.Quaternion().fromArray(tr.values, 0);
  }
  const hands = {}; let any = false;
  for (const side of ['r', 'l']) {
    const joints = HP.joints[side].map(n => ({ bone: findNode(body, n), key: clean(n) })).filter(j => j.bone && Object.values(poses).every(p => p[j.key]));
    hands[side] = { joints, state: null, from: joints.map(() => new THREE.Quaternion()), t: 1 };
    if (joints.length) any = true;
  }
  if (!any) return null;
  const tmp = new THREE.Quaternion();
  return {
    // states: { r, l } from handStates(); dt in real seconds
    update(dt, states) {
      for (const side of ['r', 'l']) {
        const h = hands[side], want = states[side]; if (!h.joints.length || !poses[want]) continue;
        if (h.state === null) { h.state = want; h.t = 1; h.joints.forEach((j, i) => h.from[i].copy(poses[want][j.key])); } // first frame: no blend
        else if (want !== h.state) { h.joints.forEach((j, i) => h.from[i].copy(j.bone.quaternion)); h.state = want; h.t = 0; } // blend from what is shown now
        h.t = Math.min(1, h.t + dt / HP.blend);
        const e = h.t * h.t * (3 - 2 * h.t);
        h.joints.forEach((j, i) => j.bone.quaternion.copy(tmp.copy(h.from[i])).slerp(poses[h.state][j.key], e));
      }
    },
    state: side => hands[side].state, // 'grip' | 'relaxed' | 'open' | null (for test drivers)
    joints: side => hands[side].joints.map(j => j.bone),
  };
}
