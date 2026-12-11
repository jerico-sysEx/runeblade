// Analytic two-bone IK on plain [x, y, z] arrays (no three: node-testable). Used by ik.js.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = len(a); return l > 1e-9 ? mul(a, 1 / l) : [0, 0, 0]; };

// A = shoulder, B = elbow (current), C = end effector (current), T = target, pole = a point that keeps the elbow bend side (default B).
// Returns { elbow, tip, l1, l2, dist, d }: the new elbow, the reached point (T, or the nearest point the arm can reach: the distance is clamped to
// [|l1 - l2|, reachMax x (l1 + l2)]), the upper / lower lengths, |T - A| and the clamped distance.
export function solveTwoBone(A, B, C, T, { pole = B, reachMax = 0.98 } = {}) {
  const l1 = len(sub(B, A)), l2 = len(sub(C, B)), AT = sub(T, A), dist = len(AT);
  const dir = dist > 1e-9 ? mul(AT, 1 / dist) : [0, -1, 0];
  const d = Math.min(Math.max(dist, Math.abs(l1 - l2) + 1e-4), (l1 + l2) * reachMax);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
  let p = sub(sub(pole, A), mul(dir, dot(sub(pole, A), dir)));
  if (len(p) < 1e-6) { // pole on the axis: any perpendicular
    p = cross(dir, Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  }
  p = norm(p);
  return { elbow: add(add(A, mul(dir, a)), mul(p, h)), tip: add(A, mul(dir, d)), l1, l2, dist, d };
}
export const vec = { sub, add, mul, dot, len, cross, norm };
