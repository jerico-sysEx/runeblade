// Pure world data (no three.js): heightfield, areas, paths, decoration layout, colliders, spawn zones.
// Runs in node too (timing test). world.js turns this data into meshes.
// Coordinates: metres, x east, z south (north = -z), map centred on 0,0, 300 x 300.
import { WORLD, MONSTERS } from '../config.js';

export const SIZE = 300, HALF = 150, WALK = 138, GN = 301; // GN = grid points per side (1 m)
export const CAMP = WORLD.camp;                           // hero spawn
export const CAMP_O = { x: CAMP.x + 2.5, z: CAMP.z - 3.5 }; // camp props origin (fire is here)
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const RNG = seed => { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

export function noise2(x, z, seed = 1) {
  const h = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = h(xi, zi), b = h(xi + 1, zi), c = h(xi, zi + 1), d = h(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, seed = 1, oct = 4) {
  let a = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { a += amp * noise2(x * f, z * f, seed + i); f *= 2; amp *= 0.5; }
  return a;
}

// ---------- paths ----------
const MAIN = [[10, 118], [5, 111], [4, 100], [12, 90], [26, 78], [32, 62], [26, 46], [10, 30], [0, 10], [4, -12], [18, -32], [22, -52], [12, -68], [-2, -86], [-6, -104], [0, -122]];
const SIDE = [
  [[26, 78], [58, 88], [92, 98], [112, 122]],       // meadow east
  [[5, 104], [-28, 108], [-52, 98], [-76, 92]],     // meadow west -> Mossback
  [[10, 30], [-22, 34], [-52, 26], [-82, 14], [-104, -6]], // forest west
  [[0, 10], [34, 0], [66, -10], [88, -8]],          // forest east -> Elder Barkling
  [[12, -68], [40, -76], [62, -92], [64, -106]],    // ruins east -> Grave Knight
  [[-2, -86], [-30, -92], [-58, -88], [-84, -98]],  // ruins west (graveyard)
];
export const BOSS = { mossback: { x: -78, z: 90 }, elderBarkling: { x: 90, z: -8 }, graveKnight: { x: 64, z: -104 } };

function spline(pts, step = 2) { // uniform Catmull-Rom, resampled every `step` m
  const dense = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let k = 0; k < 16; k++) {
      const t = k / 16, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push({ x: f(p0[0], p1[0], p2[0], p3[0]), z: f(p0[1], p1[1], p2[1], p3[1]) });
    }
  }
  dense.push({ x: pts[pts.length - 1][0], z: pts[pts.length - 1][1] });
  const out = [dense[0]]; let acc = 0;
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1], b = dense[i], l = Math.hypot(b.x - a.x, b.z - a.z);
    acc += l; if (acc >= step) { out.push(b); acc = 0; }
  }
  const last = dense[dense.length - 1]; if (out[out.length - 1] !== last) out.push(last);
  for (let i = 0; i < out.length; i++) { const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1; out[i].tx = (b.x - a.x) / l; out[i].tz = (b.z - a.z) / l; }
  return out;
}

export function createWorldData() {
  const mainPts = spline(MAIN), sidePts = SIDE.map(s => spline(s));
  const allPaths = [mainPts, ...sidePts];

  // distance-to-path grid (1 m), cap 30 m
  const DCAP = 30, dgrid = new Float32Array(GN * GN).fill(DCAP);
  for (const poly of allPaths) for (let s = 0; s < poly.length - 1; s++) {
    const a = poly[s], b = poly[s + 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
    const i0 = Math.max(0, Math.floor(Math.min(a.x, b.x) + HALF - DCAP)), i1 = Math.min(GN - 1, Math.ceil(Math.max(a.x, b.x) + HALF + DCAP));
    const j0 = Math.max(0, Math.floor(Math.min(a.z, b.z) + HALF - DCAP)), j1 = Math.min(GN - 1, Math.ceil(Math.max(a.z, b.z) + HALF + DCAP));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i - HALF, z = j - HALF; let t = ((x - a.x) * dx + (z - a.z) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)), k = j * GN + i; if (d < dgrid[k]) dgrid[k] = d;
    }
  }
  const sample = (g, x, z) => {
    let u = x + HALF, v = z + HALF; u = u < 0 ? 0 : u > GN - 1.001 ? GN - 1.001 : u; v = v < 0 ? 0 : v > GN - 1.001 ? GN - 1.001 : v;
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j, k = j * GN + i;
    return (g[k] * (1 - fu) + g[k + 1] * fu) * (1 - fv) + (g[k + GN] * (1 - fu) + g[k + GN + 1] * fu) * fv;
  };
  const pathDist = (x, z) => sample(dgrid, x, z);

  // area weights (ground colour only; warped border) and plain areaAt by z
  const weights = (x, z, out = {}) => {
    const zz = z + (fbm(x / 40, z / 40, 5) - 0.5) * 16;
    const r = 1 - smooth(-58, -42, zz), m = smooth(42, 58, zz);
    out.r = r; out.m = m; out.f = Math.max(0, 1 - r - m); return out;
  };
  const areaAt = (x, z) => z < -50 ? 'ruins' : z > 50 ? 'meadow' : 'forest';

  // heightfield
  const hgrid = new Float32Array(GN * GN), W = {};
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    const x = i - HALF, z = j - HALF, w = weights(x, z, W), d = dgrid[j * GN + i], dc = Math.hypot(x - CAMP_O.x, z - CAMP_O.z);
    const n = fbm(x / 55, z / 55, 3) - 0.47, n2 = fbm(x / 17, z / 17, 4) - 0.47;
    let h = n * (w.m * 20 + w.f * 24 + w.r * 20) + n2 * (w.m * 3 + w.f * 6 + w.r * 7);
    h *= (0.1 + 0.9 * smooth(2.5, 15, d)) * smooth(8, 20, dc);
    // tall hills on the north, east and west rims; the south rim (behind the camera) stays low and starts at the walk limit
    const e = Math.max(Math.abs(x), -z), en = 0.85 + 0.3 * fbm(x / 22, z / 22, 9);
    h += smooth(122, 150, e) * 42 * en + smooth(136, 150, z) * 10 * en;
    hgrid[j * GN + i] = h;
  }
  const heightAt = (x, z) => sample(hgrid, x, z);

  // ground colour (linear rgb) -> out[0..2]
  const lin = hex => { const f = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return [f(hex >> 16 & 255), f(hex >> 8 & 255), f(hex & 255)]; };
  const PAL = {
    m: { a: lin(0x8ad95c), b: lin(0x5cb847), c: lin(0xbfe46c), path: lin(0xc79a62) },
    f: { a: lin(0x2a6347), b: lin(0x1b4634), c: lin(0x35704b), path: lin(0x5d4630) },
    r: { a: lin(0x56425f), b: lin(0x6a5072), c: lin(0x85525a), path: lin(0x705e78) },
  };
  const ROCK = lin(0x5a5560);
  const mix = (P, n1, n2, o) => { const t1 = smooth(0.3, 0.7, n1), t2 = smooth(0.55, 0.8, n2) * 0.55; for (let k = 0; k < 3; k++) { const v = P.b[k] + (P.a[k] - P.b[k]) * t1; o[k] = v + (P.c[k] - v) * t2; } };
  const A1 = [0, 0, 0], A2 = [0, 0, 0], A3 = [0, 0, 0];
  function groundColor(x, z, y, d, out) {
    const w = weights(x, z, W), n1 = fbm(x / 7, z / 7, 21), n2 = fbm(x / 2.3, z / 2.3, 22), pn = noise2(x / 3, z / 3, 8);
    mix(PAL.m, n1, n2, A1); mix(PAL.f, n1, n2, A2); mix(PAL.r, n1, n2, A3);
    for (let k = 0; k < 3; k++) out[k] = A1[k] * w.m + A2[k] * w.f + A3[k] * w.r;
    const pm = 1 - smooth(1.2 + 0.6 * pn, 2.4 + 0.6 * pn, d);
    if (pm > 0) for (let k = 0; k < 3; k++) { const p = PAL.m.path[k] * w.m + PAL.f.path[k] * w.f + PAL.r.path[k] * w.r; out[k] += (p - out[k]) * pm * 0.95; }
    const dc = Math.hypot(x - CAMP_O.x, z - CAMP_O.z);
    if (dc < 7) { const t = smooth(7, 3.6, dc) * 0.9; for (let k = 0; k < 3; k++) out[k] += (PAL.m.path[k] - out[k]) * t; }
    const e = Math.max(Math.abs(x), Math.abs(z)), te = smooth(124, 146, e) * 0.75;
    if (te > 0) for (let k = 0; k < 3; k++) out[k] += (ROCK[k] - out[k]) * te;
    const sh = Math.min(1.12, Math.max(0.82, 0.96 + 0.012 * y));
    out[0] *= sh; out[1] *= sh; out[2] *= sh;
    return out;
  }

  // ---------- layout ----------
  const rng = RNG(20261209), items = {}, colliders = [];
  const add = (key, o) => { o.sx ??= o.s ?? 1; o.sy ??= o.s ?? 1; o.sz ??= o.s ?? 1; o.r ??= 0; o.y = heightAt(o.x, o.z) + (o.yo || 0); (items[key] ||= []).push(o); return o; };
  const col = (x, z, r) => colliders.push({ x, z, r });
  const rr = (a, b) => a + rng() * (b - a);

  class Occ {
    constructor() { this.cell = 6; this.m = new Map(); this.big = []; }
    add(x, z, r) { if (r >= 5) { this.big.push([x, z, r]); return; } const k = ((x + 200) / 6 | 0) * 1024 + ((z + 200) / 6 | 0); let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(x, z, r); }
    free(x, z, r) {
      for (const b of this.big) if ((x - b[0]) ** 2 + (z - b[1]) ** 2 < (r + b[2]) ** 2) return false;
      const ci = (x + 200) / 6 | 0, cj = (z + 200) / 6 | 0, n = Math.ceil((r + 4.5) / 6);
      for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) { const a = this.m.get(i * 1024 + j); if (!a) continue; for (let q = 0; q < a.length; q += 3) if ((x - a[q]) ** 2 + (z - a[q + 1]) ** 2 < (r + a[q + 2]) ** 2) return false; }
      return true;
    }
  }
  const occ = new Occ();
  const wt = {};
  // random positions; accepts by area weight, path distance, free space. Reserves space (occupy = true).
  function scatter(n, { x0 = -146, x1 = 146, z0 = -146, z1 = 146, w = null, pow = 1, r = 1, minPath = 0, maxPath = 1e9, tries = 30, accept = null, occupy = true } = {}) {
    const out = [];
    for (let k = 0; k < n; k++) for (let t = 0; t < tries; t++) {
      const x = rr(x0, x1), z = rr(z0, z1);
      if (w) { weights(x, z, wt); if (rng() >= Math.pow(wt[w], pow)) continue; }
      const pd = pathDist(x, z); if (pd < minPath || pd > maxPath) continue;
      if (accept && !accept(x, z)) continue;
      if (occupy) { if (!occ.free(x, z, r)) continue; occ.add(x, z, r); }
      out.push({ x, z }); break;
    }
    return out;
  }

  // reserve camp, bosses
  occ.add(CAMP_O.x, CAMP_O.z, 9.5);
  for (const b of Object.values(BOSS)) occ.add(b.x, b.z, 10);

  // spawn zones
  const spawnZones = [];
  const bytype = {}; for (const [id, m] of Object.entries(MONSTERS)) if (m.kind !== 'boss') (bytype[m.area] ||= []).push([id, m.levels[0]]);
  for (const a of Object.keys(bytype)) bytype[a].sort((p, q) => p[1] - q[1]);
  const zoneSpec = { meadow: [6, 55, 145], forest: [8, -46, 46], ruins: [7, -126, -54] };
  for (const [area, [n, za, zb]] of Object.entries(zoneSpec)) {
    let placed = 0;
    for (let t = 0; t < 4000 && placed < n; t++) {
      const x = rr(-118, 118), z = rr(Math.min(za, zb), Math.max(za, zb)), r = Math.round(rr(9, 13));
      if (areaAt(x, z) !== area) continue;
      if (pathDist(x, z) < r * 0.5 + 5) continue;
      if (Math.hypot(x - CAMP.x, z - CAMP.z) < 24 + r) continue;
      if (Object.values(BOSS).some(b => Math.hypot(x - b.x, z - b.z) < 16 + r)) continue;
      if (spawnZones.some(q => Math.hypot(x - q.x, z - q.z) < q.r + r + 14)) continue;
      const list = bytype[area]; let tt;
      if (area === 'meadow') tt = Math.hypot(x - CAMP.x, z - CAMP.z) / 110;
      else if (area === 'forest') tt = (50 - z) / 100;
      else tt = (-50 - z) / 76;
      const k = Math.min(list.length, 1 + Math.floor(Math.max(0, tt) * list.length));
      spawnZones.push({ area, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, r, types: list.slice(0, k).map(p => p[0]) });
      occ.add(x, z, r * 0.5 + 2); placed++;
    }
  }

  // --- camp ---
  const campTent = (() => { // tent local (4.8,-3.4), yaw as in the concept
    const th = Math.atan2(-4.8, 3.4) + 0.15, c = Math.cos(th), s = Math.sin(th);
    const toW = (lx, lz) => ({ x: CAMP_O.x + 4.8 + lx * c + lz * s, z: CAMP_O.z - 3.4 - lx * s + lz * c });
    return { th, toW };
  })();
  { const a = campTent.toW(0, -0.9), b = campTent.toW(0, 0.9); col(a.x, a.z, 1.35); col(b.x, b.z, 1.35); }
  col(CAMP_O.x, CAMP_O.z, 1.05);                                   // campfire
  col(CAMP_O.x + 3.4, CAMP_O.z + 2.4, 0.6); col(CAMP_O.x + 4.5, CAMP_O.z + 2.9, 0.55); // crates
  col(CAMP_O.x - 2.4, CAMP_O.z - 1.2, 0.3);                        // lantern post
  add('postLantern', { x: CAMP_O.x - 2.4, z: CAMP_O.z - 1.2, s: 1, r: 0.9, g: 'm', camp: true });

  // --- waystones: camp, mid-forest and ruins entrance (on the main path, 3.6 m to the side) ---
  const mp = zz => mainPts.reduce((b, p) => Math.abs(p.z - zz) < Math.abs(b.z - zz) ? p : b);
  const wsSide = (zz, sg) => { const p = mp(zz); return { x: p.x - p.tz * 3.6 * sg, z: p.z + p.tx * 3.6 * sg }; };
  const waystones = [
    { id: 'camp', name: 'Camp Waystone', x: CAMP.x - 4, z: CAMP.z + 3 },
    { id: 'forest', name: 'Mossveil Waystone', ...wsSide(12, 1) },
    { id: 'ruins', name: 'Emberfall Waystone', ...wsSide(-57, 1) },
  ];
  for (const w of waystones) { w.y = heightAt(w.x, w.z); col(w.x, w.z, 0.8); occ.add(w.x, w.z, 2.5); }

  // --- tree and rock helpers ---
  const tree = (key, x, z, s, g) => { add(key, { x, z, s, r: rr(0, 6.28), g }); col(x, z, 0.1 * s + 0.25); };
  const rock = (x, z, s, g) => { const k = ['rockA', 'rockC', 'rockE'][(rng() * 3) | 0]; add(k, { x, z, s, r: rr(0, 6.28), g }); col(x, z, 0.17 * s); };

  // --- meadow ---
  for (const p of scatter(95, { z0: 36, w: 'm', r: 2.2, minPath: 4 })) tree('treeA', p.x, p.z, rr(3.6, 5.6), 'm');
  for (const p of scatter(65, { z0: 36, w: 'm', r: 2.2, minPath: 4 })) tree('treeB', p.x, p.z, rr(3.6, 5.6), 'm');
  for (const p of scatter(20, { z0: 36, w: 'm', r: 4, minPath: 6 })) { const s = rr(2.4, 3.4); add('treesSmallA', { x: p.x, z: p.z, s, r: rr(0, 6.28), g: 'm', yo: -0.5 }); col(p.x, p.z, 0.4 * s); }
  for (const p of scatter(10, { z0: 36, w: 'm', r: 4.5, minPath: 7 })) { const s = rr(2.4, 3.2); add('treesMedB', { x: p.x, z: p.z, s, r: rr(0, 6.28), g: 'm', yo: -0.5 }); col(p.x, p.z, 0.4 * s); }
  for (const p of scatter(28, { z0: 36, w: 'm', r: 1.6, minPath: 2.5 })) rock(p.x, p.z, rr(4, 8), 'm');

  // --- forest ---
  const fTrees = scatter(1150, { z0: -62, z1: 62, w: 'f', r: 1.1, minPath: 4.6 });
  fTrees.forEach((p, i) => tree(i % 2 ? 'treeB' : 'treeA', p.x, p.z, rr(4.2, 6.6), 'f'));
  for (const p of scatter(34, { z0: -62, z1: 62, w: 'f', r: 1.8, minPath: 2.3 })) rock(p.x, p.z, rr(3.5, 6.5), 'f');
  for (const p of scatter(260, { z0: -62, z1: 62, w: 'f', r: 0.9, minPath: 2.2 })) { const s = rr(0.9, 1.9); add('bush', { x: p.x, z: p.z, sx: s * 1.3, sy: s * 0.8, sz: s * 1.3, r: rr(0, 6.28), yo: 0.15, hsl: [rr(0.37, 0.43), 0.6, rr(0.06, 0.14)], g: 'f' }); }
  for (const p of scatter(18, { z0: -62, z1: 62, w: 'f', r: 2.8, minPath: 2.8 })) { const s = rr(0.8, 1.4), yaw = rr(0, 6.28); add('log', { x: p.x, z: p.z, s, r: yaw, yo: 0.3, g: 'f' }); const dx = Math.cos(yaw) * 1.3 * s, dz = -Math.sin(yaw) * 1.3 * s; col(p.x + dx, p.z + dz, 0.5); col(p.x - dx, p.z - dz, 0.5); }
  for (const p of scatter(26, { z0: -62, z1: 62, w: 'f', r: 1, minPath: 2.5 })) { const s = rr(0.8, 1.5); add('stump', { x: p.x, z: p.z, s, r: rr(0, 6.28), g: 'f' }); col(p.x, p.z, 0.6 * s); }
  const mcols = [[0.88, 0.33, 0.24], [0.95, 0.63, 0.23], [0.72, 0.47, 0.91], [0.96, 0.89, 0.75]];
  for (const c of scatter(130, { z0: -62, z1: 62, w: 'f', minPath: 2, occupy: false })) {
    const mc = mcols[(rng() * 4) | 0], n = 3 + ((rng() * 5) | 0);
    for (let i = 0; i < n; i++) { const x = c.x + rr(-1.5, 1.5), z = c.z + rr(-1.5, 1.5); if (pathDist(x, z) < 1.4) continue; add('mush', { x, z, s: rr(0.7, 1.8), r: rr(0, 6), color: mc, g: 'f' }); }
  }
  const glow = scatter(95, { z0: -62, z1: 62, w: 'f', r: 1.2, minPath: 1.8 });
  glow.forEach(p => add('glowMush', { x: p.x, z: p.z, s: rr(0.9, 1.5), r: rr(0, 6), g: 'f' }));
  const glowPts = glow.map(p => [p.x, heightAt(p.x, p.z) + 0.5, p.z]);

  // --- ruins ---
  const rp = mainPts.filter(p => p.z < -52 && p.z > -124);
  const at = zz => rp.reduce((b, p) => Math.abs(p.z - zz) < Math.abs(b.z - zz) ? p : b);
  const side = (p, off) => ({ x: p.x - p.tz * off, z: p.z + p.tx * off });
  const yawOf = p => Math.atan2(p.tx, p.tz);
  const lamps = []; // [x,y,z] glow points of lanterns
  const pools = []; // lantern light pools
  const put = (key, x, z, o = {}) => { const it = add(key, { x, z, g: 'r', ...o }); return it; };
  { const a = at(-62); put('arch', a.x, a.z, { s: 1.45, r: yawOf(a), yo: -0.1 }); const s = 1.45, c = Math.cos(yawOf(a)), sn = Math.sin(yawOf(a)); for (const lx of [-1.85 * s, 1.85 * s]) col(a.x + lx * c, a.z - lx * sn, 0.55 * s); occ.add(a.x, a.z, 4); }
  { const a = at(-98); put('arch', a.x, a.z, { s: 1.3, r: yawOf(a), yo: -0.1 }); const s = 1.3, c = Math.cos(yawOf(a)), sn = Math.sin(yawOf(a)); for (const lx of [-1.85 * s, 1.85 * s]) col(a.x + lx * c, a.z - lx * sn, 0.55 * s); occ.add(a.x, a.z, 4); }
  // pillars beside the path (some broken)
  rp.forEach((p, k) => {
    if (k % 7 !== 3) return;
    for (const sg of [-1, 1]) {
      if (rng() < 0.2) continue; const q = side(p, sg * (4.4 + rng() * 1.2)); if (!occ.free(q.x, q.z, 1)) continue; occ.add(q.x, q.z, 1);
      const full = rng() < 0.4; put('pillar', q.x, q.z, { sx: 1, sy: full ? 1 : 0.3 + rng() * 0.55, sz: 1, r: rr(0, 6), yo: -0.2, tx: rr(-0.06, 0.06), tz: rr(-0.06, 0.06) }); col(q.x, q.z, 0.55);
    }
  });
  rp.forEach((p, k) => { // lantern posts
    if (k % 10 !== 6) return; const q = side(p, (k % 20 === 6 ? 1 : -1) * 3.0); if (!occ.free(q.x, q.z, 0.8)) return; occ.add(q.x, q.z, 0.8);
    const yaw = yawOf(p) + (k % 20 === 6 ? 0 : Math.PI); const it = put('postLantern', q.x, q.z, { s: 1, r: yaw }); col(q.x, q.z, 0.4); it.lamp = true;
  });
  rp.forEach(p => put('pathTile', p.x + rr(-0.2, 0.2), p.z, { s: 1.45, r: yawOf(p) + rr(-0.15, 0.15), yo: -0.04 }));
  // graveyard on the west side path
  { const gx0 = -78, gz0 = -118;
    for (let row = 0; row < 5; row++) for (let c = 0; c < 8; c++) {
      const x = gx0 + 2 + c * 4.2 + rr(-0.4, 0.4), z = gz0 + 3 + row * 6 + rr(-0.4, 0.4); if (pathDist(x, z) < 4 || rng() < 0.15) continue;
      const roll = rng(), o = { s: rr(1.1, 1.4), r: rr(-0.15, 0.15), tx: rr(-0.06, 0.06), tz: rr(-0.07, 0.07) };
      const key = roll < 0.55 ? 'gravestone' : roll < 0.8 ? 'graveA' : 'graveBroken'; put(key, x, z, o); col(x, z, key === 'gravestone' ? 0.6 : 0.8); occ.add(x, z, 1.5);
    }
    for (let k = 0; k < 8; k++) { const x = gx0 + 2 + k * 4.2; put('fencePillar', x, gz0 - 1, { s: 1.1, r: rr(0, 6) }); col(x, gz0 - 1, 0.35); if (k < 7) { put('fenceBroken', x + 2.1, gz0 - 1, { s: 1, r: 0 }); col(x + 1, gz0 - 1, 0.45); col(x + 3.2, gz0 - 1, 0.45); } occ.add(x, gz0 - 1, 1.6); }
  }
  // shrine + candles next to the main path
  { const a = at(-76), q = side(a, 8), c = side(a, -7.5); put('shrine', q.x, q.z, { s: 1.7, r: yawOf(a) + 1.2 }); col(q.x, q.z, 1.0); occ.add(q.x, q.z, 2.2); put('candles', c.x, c.z, { s: 1.7, r: 0.4 }); col(c.x, c.z, 1.0); occ.add(c.x, c.z, 1.8); lamps.push([c.x, heightAt(c.x, c.z) + 2.0, c.z]); pools.push({ x: c.x, z: c.z, s: 1 }); }
  // boss ring: pillars and standing lanterns around the Grave Knight spot
  { const b = BOSS.graveKnight;
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.3, x = b.x + Math.cos(a) * 12.5, z = b.z + Math.sin(a) * 12.5; if (pathDist(x, z) < 3) continue; put('pillar', x, z, { sx: 1.1, sy: i % 2 ? 0.55 : 1, sz: 1.1, r: rr(0, 6), yo: -0.2 }); col(x, z, 0.6); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + 0.9, x = b.x + Math.cos(a) * 8.5, z = b.z + Math.sin(a) * 8.5; if (pathDist(x, z) < 2) continue; put('lanternStanding', x, z, { s: 1.5, r: rr(0, 6) }); col(x, z, 0.4); lamps.push([x, heightAt(x, z) + 1.1, z]); pools.push({ x, z, s: 0.7 }); }
  }
  for (const p of scatter(16, { z0: -126, z1: -54, w: 'r', r: 1.2, minPath: 2.5 })) { put('lanternStanding', p.x, p.z, { s: 1.5, r: rr(0, 6) }); col(p.x, p.z, 0.4); lamps.push([p.x, heightAt(p.x, p.z) + 1.1, p.z]); pools.push({ x: p.x, z: p.z, s: 0.7 }); }
  for (const it of items.postLantern || []) if (it.lamp) { const c = Math.cos(it.r), s = Math.sin(it.r); lamps.push({ post: it }); pools.push({ x: it.x, z: it.z, s: 1 }); }
  const dead = scatter(130, { z0: -130, z1: -40, w: 'r', r: 2.2, minPath: 3.6 });
  dead.forEach((p, i) => { const key = i < 32 ? 'deadL' : i < 80 ? 'deadM' : 'deadS', s = key === 'deadL' ? rr(1.1, 1.6) : rr(1.1, 1.8); put(key, p.x, p.z, { s, r: rr(0, 6.28), g: 'r2' }); col(p.x, p.z, 0.22 * s); });
  for (const p of scatter(90, { z0: -130, z1: -40, w: 'r', r: 0.5, minPath: 1.2 })) put('bone', p.x, p.z, { s: rr(1.4, 2.4), r: rr(0, 6.28), g: 'r' });
  for (const p of scatter(26, { z0: -130, z1: -40, w: 'r', r: 0.6, minPath: 1.4 })) put('skull', p.x, p.z, { s: rr(0.8, 1.2), r: rr(0, 6.28), g: 'r' });
  for (const p of scatter(10, { z0: -130, z1: -40, w: 'r', r: 1, minPath: 2 })) put('ribcage', p.x, p.z, { s: rr(1.1, 1.5), r: rr(0, 6.28), g: 'r' });

  // --- world edge: dense trees on the rising hills ---
  // the south rim is behind the camera, so its trees start at the walk limit (they would block the view at the camp)
  const edge = scatter(1500, { w: null, r: 1.5, tries: 12, accept: (x, z) => { const e = Math.max(Math.abs(x), -z); return (e > 116 || z > 136) && Math.max(e, z) < 149 && pathDist(x, z) > 4; } });
  edge.forEach((p, i) => {
    const a = areaAt(p.x, p.z);
    if (a === 'ruins') { const s = rr(1.3, 2); put(i % 3 ? 'deadM' : 'deadL', p.x, p.z, { s, r: rr(0, 6.28), g: 'r2' }); col(p.x, p.z, 0.22 * s); }
    else tree(i % 2 ? 'treeB' : 'treeA', p.x, p.z, a === 'forest' ? rr(5, 7) : rr(4.5, 6.5), a === 'forest' ? 'f' : 'm');
  });

  // --- small ground cover (no colliders, no reserve) ---
  const tufts = (n, g, color, mask, z0, z1, w) => { const out = []; for (let t = 0; t < n * 2 && out.length < n; t++) { const x = rr(-148, 148), z = rr(z0, z1); weights(x, z, wt); if (rng() >= wt[w]) continue; if (pathDist(x, z) < 1.5) continue; if (mask && !mask(x, z)) continue; const s = rr(0.8, 1.6); add('tuft', { x, z, s, yo: -0.02, r: rr(0, 6.28), g, hsl: [color[0] + rr(-0.025, 0.025), color[1] + rr(-0.06, 0.06), color[2] + rr(-0.06, 0.06)] }); out.push(1); } };
  tufts(5200, 'm', [0.27, 0.62, 0.42], (x, z) => fbm(x / 9 + 40, z / 9, 31) > 0.38 && Math.hypot(x - CAMP_O.x, z - CAMP_O.z) > 8, 30, 150, 'm');
  tufts(6500, 'f', [0.45, 0.5, 0.17], null, -70, 70, 'f');
  tufts(3000, 'r', [0.88, 0.14, 0.34], (x, z) => fbm(x / 8, z / 8, 12) > 0.42, -150, -30, 'r');
  const fcols = [[1, 0.96, 0.66], [1, 0.56, 0.72], [1, 1, 1], [0.62, 0.78, 1], [1, 0.7, 0.28], [0.85, 0.63, 1]];
  for (let p = 0; p < 60; p++) {
    const px = rr(-140, 140), pz = rr(40, 146); if (areaAt(px, pz) !== 'meadow' || pathDist(px, pz) < 2.5 || Math.hypot(px - CAMP_O.x, pz - CAMP_O.z) < 10) continue;
    const fc = fcols[(rng() * 6) | 0], n = 25 + ((rng() * 30) | 0);
    for (let i = 0; i < n; i++) { const a = rr(0, 6.28), d = Math.sqrt(rng()) * 4.5, x = px + Math.cos(a) * d, z = pz + Math.sin(a) * d; if (pathDist(x, z) < 1.8) continue; add('flower', { x, z, s: rr(0.9, 1.7), r: 0, color: fc }); }
  }

  // --- light shafts (forest), fog patches (ruins) ---
  const shafts = []; for (let i = 0; i < 46; i++) { const x = rr(-110, 110), z = rr(-44, 44); shafts.push({ x, z, y: heightAt(x, z) - 1, s: rr(0.8, 1.4) }); }

  // ---------- collision grid ----------
  const CELL = 4, PAD = 2, CN = Math.ceil(SIZE / CELL) + 1;
  const cnt = new Int32Array(CN * CN + 1);
  const cellsOf = c => { const R = c.r + PAD; return [Math.max(0, Math.floor((c.x - R + HALF) / CELL)), Math.min(CN - 1, Math.floor((c.x + R + HALF) / CELL)), Math.max(0, Math.floor((c.z - R + HALF) / CELL)), Math.min(CN - 1, Math.floor((c.z + R + HALF) / CELL))]; };
  for (const c of colliders) { const [i0, i1, j0, j1] = cellsOf(c); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cnt[j * CN + i + 1]++; }
  for (let i = 0; i < CN * CN; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, CN * CN), cellList = new Int32Array(cnt[CN * CN]);
  colliders.forEach((c, idx) => { const [i0, i1, j0, j1] = cellsOf(c); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cellList[fill[j * CN + i]++] = idx; });
  const cxs = new Float32Array(colliders.map(c => c.x)), czs = new Float32Array(colliders.map(c => c.z)), crs = new Float32Array(colliders.map(c => c.r));
  function blocked(x, z, r = 0) {
    if (x - r < -WALK || x + r > WALK || z - r < -WALK || z + r > WALK) return true;
    let i0, i1, j0, j1;
    if (r <= PAD) { i0 = i1 = Math.floor((x + HALF) / CELL); j0 = j1 = Math.floor((z + HALF) / CELL); }
    else { const q = r - PAD; i0 = Math.max(0, Math.floor((x - q + HALF) / CELL)); i1 = Math.min(CN - 1, Math.floor((x + q + HALF) / CELL)); j0 = Math.max(0, Math.floor((z - q + HALF) / CELL)); j1 = Math.min(CN - 1, Math.floor((z + q + HALF) / CELL)); }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = j * CN + i; for (let k = cnt[c], e = cnt[c + 1]; k < e; k++) { const id = cellList[k], dx = x - cxs[id], dz = z - czs[id], rs = r + crs[id]; if (dx * dx + dz * dz < rs * rs) return true; }
    }
    return false;
  }

  // boss spots must be open
  const bossSpots = {}; for (const [k, b] of Object.entries(BOSS)) bossSpots[k] = { x: b.x, z: b.z };
  const paths = allPaths.map(p => { const o = []; for (let i = 0; i < p.length; i += 3) o.push({ x: Math.round(p[i].x * 10) / 10, z: Math.round(p[i].z * 10) / 10 }); const l = p[p.length - 1]; o.push({ x: l.x, z: l.z }); return o; });

  return { size: SIZE, heightAt, areaAt, camp: { x: CAMP.x, z: CAMP.z }, colliders, blocked, spawnZones, bossSpots, paths,
    waystones: waystones.map(w => ({ id: w.id, name: w.name, x: w.x, z: w.z })),
    // internal, for world.js
    _: { items, glowPts, lamps, pools, shafts, pathDist, weights, groundColor, mainPts, hgrid, GN } };
}
